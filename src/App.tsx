import React, { useState, useCallback, useEffect, Component, ReactNode } from 'react';
import { useDropzone } from 'react-dropzone';
import { GoogleGenAI } from "@google/genai";
import { motion, AnimatePresence } from "motion/react";
import { 
  Upload, 
  Sparkles, 
  RefreshCw, 
  Download, 
  Image as ImageIcon, 
  Shirt,
  MapPin,
  Loader2,
  X,
  LogIn,
  LogOut,
  User as UserIcon
} from 'lucide-react';
import { cn } from './lib/utils';
import { 
  auth, 
  db, 
  loginWithGoogle, 
  logout, 
  handleFirestoreError, 
  OperationType,
  UserProfile
} from './firebase';
import { 
  onAuthStateChanged, 
  User 
} from 'firebase/auth';
import { 
  doc, 
  setDoc, 
  serverTimestamp
} from 'firebase/firestore';

// Error Boundary Component
// Removed due to lint issues with class components in this environment

// Initialize Gemini API
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [clothing, setClothing] = useState('');
  const [environment, setEnvironment] = useState('');
  const [additionalPrompt, setAdditionalPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [error, setError] = useState<string | null>(null);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [hasConsent, setHasConsent] = useState<boolean>(() => {
    return document.cookie.includes('clonevision_consent=true');
  });

  // AdSense Preparation: Load script only after consent
  useEffect(() => {
    if (hasConsent) {
      // This is where you would normally load the AdSense script
      // Example:
      // const script = document.createElement('script');
      // script.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-XXXXXXXXXXXXXXXX";
      // script.async = true;
      // script.crossOrigin = "anonymous";
      // document.head.appendChild(script);
      console.log("Consent granted. Ready for AdSense.");
    }
  }, [hasConsent]);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);

      if (currentUser) {
        // Sync user profile to Firestore
        const userRef = doc(db, 'users', currentUser.uid);
        try {
          await setDoc(userRef, {
            uid: currentUser.uid,
            email: currentUser.email,
            displayName: currentUser.displayName,
            photoURL: currentUser.photoURL,
            createdAt: serverTimestamp()
          }, { merge: true });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${currentUser.uid}`);
        }
      }
    });
    return () => unsubscribe();
  }, []);

  const messages = [
    "Mapeando características faciais...",
    "Analisando estrutura corporal e cabelo...",
    "Preservando sua identidade única...",
    "Ajustando vestimentas ao seu corpo...",
    "Renderizando clone em alta definição...",
  ];

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        setOriginalImage(reader.result as string);
        setError(null);
      };
      reader.readAsDataURL(file);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'image/jpeg': [], 'image/png': [], 'image/webp': [] },
    multiple: false
  } as any);

  const generateClone = async () => {
    if (!originalImage || !clothing || !environment) return;

    setIsGenerating(true);
    setError(null);
    setGeneratedImage(null);

    let msgIndex = 0;
    const interval = setInterval(() => {
      setLoadingMessage(messages[msgIndex % messages.length]);
      msgIndex++;
    }, 2500);

    try {
      const base64Data = originalImage.split(',')[1];
      const mimeType = originalImage.split(';')[0].split(':')[1];

      // Step 1: Analyze the image to get a detailed description of the person
      // This helps the model "map" the features better for the final generation
      const analysisPrompt = "Analyze this image and provide a detailed description of the person's face, hair style, hair color, eye color, and body shape. Focus on unique identifying features that must be preserved.";
      
      const analysisResponse = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            { inlineData: { data: base64Data, mimeType: mimeType } },
            { text: analysisPrompt },
          ],
        },
      });

      const personDescription = analysisResponse.text || "the person in the image";

      // Step 2: Generate the final image using the analysis and user inputs
      const finalPrompt = `
        TASK: Create a new image of the person from the original photo.
        
        PERSON IDENTITY (MANDATORY): 
        Replicate faithfully: ${personDescription}.
        The face, hair, and body shape MUST be identical to the original image.
        
        NEW CLOTHING: 
        The person is now wearing: "${clothing}". 
        CRITICAL: The clothing must be perfectly adjusted and tailored to the person's specific body shape from the original image.
        
        NEW ENVIRONMENT: 
        The person is now located in: "${environment}".
        
        ADDITIONAL DETAILS: 
        ${additionalPrompt}
        
        TECHNICAL REQUIREMENTS:
        - Maintain the same pose and camera angle as the original.
        - The final image must look like a professional, realistic photograph.
        - No distortions or artifacts.
      `;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            { inlineData: { data: base64Data, mimeType: mimeType } },
            { text: finalPrompt },
          ],
        },
        config: {
          imageConfig: {
            aspectRatio: aspectRatio as any
          }
        }
      });

      let foundImage = false;
      const candidates = response.candidates || [];
      if (candidates.length > 0) {
        for (const part of candidates[0].content.parts) {
          if (part.inlineData) {
            const resultUrl = `data:image/png;base64,${part.inlineData.data}`;
            setGeneratedImage(resultUrl);
            foundImage = true;
            break;
          }
        }
      }

      if (!foundImage) {
        throw new Error("Não foi possível gerar a imagem. Tente uma descrição diferente.");
      }

    } catch (err: any) {
      console.error(err);
      setError(err.message || "Ocorreu um erro ao gerar a imagem.");
    } finally {
      clearInterval(interval);
      setIsGenerating(false);
    }
  };

  const downloadImage = () => {
    if (!generatedImage) return;
    const link = document.createElement('a');
    link.href = generatedImage;
    link.download = 'clone-vision-result.png';
    link.click();
  };

  const reset = () => {
    setOriginalImage(null);
    setGeneratedImage(null);
    setClothing('');
    setEnvironment('');
    setAdditionalPrompt('');
    setError(null);
  };

  const handleAcceptConsent = () => {
    const sevenDaysInSeconds = 7 * 24 * 60 * 60;
    document.cookie = `clonevision_consent=true; max-age=${sevenDaysInSeconds}; path=/; SameSite=Lax`;
    setHasConsent(true);
  };

  if (!hasConsent) {
    return (
      <div className="fixed inset-0 z-[9999] bg-brutal-black/95 flex items-center justify-center p-4 backdrop-blur-sm">
        <motion.div 
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="bg-white border-8 border-neon-green p-8 md:p-12 max-w-2xl w-full space-y-8 shadow-[20px_20px_0px_0px_rgba(0,255,0,1)]"
        >
          <div className="flex items-center gap-4">
            <div className="bg-brutal-black text-neon-green p-3">
              <Sparkles className="w-10 h-10" />
            </div>
            <h2 className="text-4xl md:text-5xl font-display uppercase leading-none">
              AVISO DE<br />PRIVACIDADE
            </h2>
          </div>

          <div className="space-y-4 text-lg font-bold">
            <p>
              Para utilizar o <span className="text-neon-green bg-brutal-black px-1">CLONEVISION AI</span>, precisamos utilizar cookies essenciais e de análise.
            </p>
            <p className="opacity-70">
              Isso nos ajuda a manter o serviço funcionando, prevenir abusos e, futuramente, exibir anúncios personalizados via Google AdSense para manter a ferramenta gratuita.
            </p>
            <p className="text-sm border-l-4 border-brutal-black pl-4 py-2">
              Em conformidade com a LGPD, informamos que ao clicar em aceitar, você concorda com o uso desses dados pelos próximos 7 dias. O uso do webapp é condicionado a este aceite.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 pt-4">
            <button 
              onClick={handleAcceptConsent}
              className="flex-1 bg-neon-green text-brutal-black border-4 border-brutal-black py-4 px-8 font-black text-xl uppercase tracking-widest hover:bg-brutal-black hover:text-neon-green transition-all active:scale-95"
            >
              ACEITAR E CONTINUAR
            </button>
            <a 
              href="/privacy.html" 
              className="sm:w-1/3 border-4 border-brutal-black py-4 px-4 text-center font-bold uppercase text-sm flex items-center justify-center hover:bg-gray-100 transition-colors"
            >
              POLÍTICA DE PRIVACIDADE
            </a>
          </div>
        </motion.div>
      </div>
    );
  }

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-gallery-white flex items-center justify-center">
        <Loader2 className="w-12 h-12 animate-spin text-brutal-black" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gallery-white selection:bg-neon-green selection:text-brutal-black">
        {/* Marquee Header */}
        <div className="bg-brutal-black text-gallery-white overflow-hidden py-2 border-b-2 border-brutal-black">
          <div className="marquee-track whitespace-nowrap">
            {[...Array(10)].map((_, i) => (
              <span key={i} className="font-display text-2xl mx-8 tracking-wider">
                CLONEVISION AI • MANTENHA A IDENTIDADE • MUDE O MUNDO • CLONEVISION AI •
              </span>
            ))}
          </div>
        </div>

        {/* Auth Header */}
        <div className="bg-white border-b-4 border-brutal-black py-4 px-6 flex justify-between items-center">
          <div className="font-display text-2xl">CLONEVISION</div>
          <div>
            {user ? (
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  {user.photoURL ? (
                    <img src={user.photoURL} alt={user.displayName || ''} className="w-8 h-8 rounded-full border-2 border-brutal-black" />
                  ) : (
                    <UserIcon className="w-8 h-8 p-1 border-2 border-brutal-black rounded-full" />
                  )}
                  <span className="font-bold text-sm hidden md:block">{user.displayName}</span>
                </div>
                <button 
                  onClick={logout}
                  className="bg-brutal-black text-white px-4 py-2 text-sm font-bold hover:bg-red-500 transition-colors flex items-center gap-2"
                >
                  <LogOut className="w-4 h-4" /> SAIR
                </button>
              </div>
            ) : (
              <button 
                onClick={loginWithGoogle}
                className="bg-neon-green text-brutal-black border-4 border-brutal-black px-6 py-2 font-black uppercase tracking-widest hover:bg-brutal-black hover:text-neon-green transition-all flex items-center gap-2"
              >
                <LogIn className="w-5 h-5" /> ENTRAR COM GOOGLE
              </button>
            )}
          </div>
        </div>

      <main className="max-w-7xl mx-auto px-4 py-12 md:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12">
        {/* Left Column: Controls */}
        <div className="lg:col-span-5 space-y-12">
          <header className="space-y-4">
            <h1 className="text-7xl md:text-8xl leading-[0.85] tracking-tighter">
              CLONE<br />VISION
            </h1>
            <p className="text-xl font-medium max-w-md opacity-80">
              Crie clones perfeitos de si mesmo em qualquer lugar, com qualquer roupa.
            </p>
          </header>

          <div className="space-y-8">
            {/* Step 1: Upload */}
            <section className="space-y-4">
              <div className="flex items-center gap-4">
                <span className="font-display text-4xl text-neon-green bg-brutal-black px-3 py-1">01</span>
                <h2 className="text-2xl">UPLOAD DA FOTO</h2>
              </div>
              
              {!originalImage ? (
                <div 
                  {...getRootProps()} 
                  className={cn(
                    "border-4 border-dashed border-brutal-black p-12 text-center cursor-pointer transition-all hover:bg-neon-green/10",
                    isDragActive && "bg-neon-green/20 border-neon-green"
                  )}
                >
                  <input {...getInputProps()} />
                  <Upload className="w-12 h-12 mx-auto mb-4" />
                  <p className="font-bold">Arraste sua foto aqui ou clique para selecionar</p>
                  <p className="text-sm opacity-60 mt-2">PNG, JPG até 5MB</p>
                </div>
              ) : (
                <div className="relative group border-4 border-brutal-black overflow-hidden aspect-square max-w-sm mx-auto bg-gray-100">
                  <img 
                    src={originalImage} 
                    alt="Original" 
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <button 
                    onClick={() => setOriginalImage(null)}
                    className="absolute top-2 right-2 p-2 bg-brutal-black text-gallery-white hover:bg-red-500 transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              )}
            </section>

            {/* Step 2: Inputs */}
            <section className="space-y-6">
              <div className="flex items-center gap-4">
                <span className="font-display text-4xl text-neon-green bg-brutal-black px-3 py-1">02</span>
                <h2 className="text-2xl">CUSTOMIZAÇÃO</h2>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase tracking-widest flex items-center gap-2">
                    <Shirt className="w-4 h-4" /> O que você quer vestir?
                  </label>
                  <input 
                    type="text" 
                    value={clothing}
                    onChange={(e) => setClothing(e.target.value)}
                    placeholder="Ex: Terno futurista neon, vestido de gala vermelho..."
                    className="w-full border-4 border-brutal-black p-4 font-bold focus:bg-neon-green/10 outline-none transition-colors"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-black uppercase tracking-widest flex items-center gap-2">
                    <MapPin className="w-4 h-4" /> Onde você quer estar?
                  </label>
                  <input 
                    type="text" 
                    value={environment}
                    onChange={(e) => setEnvironment(e.target.value)}
                    placeholder="Ex: Marte, Cyberpunk Tokyo, Praia paradisíaca..."
                    className="w-full border-4 border-brutal-black p-4 font-bold focus:bg-neon-green/10 outline-none transition-colors"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-black uppercase tracking-widest flex items-center gap-2">
                    <Sparkles className="w-4 h-4" /> Detalhes Adicionais (Opcional)
                  </label>
                  <textarea 
                    value={additionalPrompt}
                    onChange={(e) => setAdditionalPrompt(e.target.value)}
                    placeholder="Ex: Adicione óculos escuros, mude a iluminação para pôr do sol..."
                    className="w-full border-4 border-brutal-black p-4 font-bold focus:bg-neon-green/10 outline-none transition-colors min-h-[100px] resize-none"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-black uppercase tracking-widest flex items-center gap-2">
                    <ImageIcon className="w-4 h-4" /> Tamanho da Imagem
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { label: '1:1', value: '1:1', desc: 'Quadrado' },
                      { label: '3:4', value: '3:4', desc: 'Retrato' },
                      { label: '9:16', value: '9:16', desc: 'Story' },
                      { label: '16:9', value: '16:9', desc: 'Widescreen' }
                    ].map((ratio) => (
                      <button
                        key={ratio.value}
                        onClick={() => setAspectRatio(ratio.value)}
                        className={cn(
                          "border-4 border-brutal-black p-2 flex flex-col items-center justify-center transition-all hover:bg-neon-green/20",
                          aspectRatio === ratio.value ? "bg-neon-green text-brutal-black" : "bg-white text-brutal-black"
                        )}
                      >
                        <span className="font-display text-lg">{ratio.label}</span>
                        <span className="text-[10px] font-bold uppercase opacity-60">{ratio.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button 
                onClick={generateClone}
                disabled={!originalImage || !clothing || !environment || isGenerating}
                className={cn(
                  "w-full bg-brutal-black text-gallery-white py-6 text-2xl font-display flex items-center justify-center gap-4 transition-all active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed",
                  !isGenerating && "hover:bg-neon-green hover:text-brutal-black"
                )}
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-8 h-8 animate-spin" />
                    GERANDO...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-8 h-8" />
                    CRIAR CLONE
                  </>
                )}
              </button>
            </section>
          </div>
        </div>

        {/* Right Column: Result */}
        <div className="lg:col-span-7 flex flex-col">
          <div className="flex items-center gap-4 mb-8">
            <span className="font-display text-4xl text-neon-green bg-brutal-black px-3 py-1">03</span>
            <h2 className="text-2xl">RESULTADO</h2>
          </div>

          <div className="flex-1 border-4 border-brutal-black relative min-h-[500px] bg-gray-50 flex items-center justify-center overflow-hidden">
            <AnimatePresence mode="wait">
              {isGenerating ? (
                <motion.div 
                  key="loading"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex flex-col items-center gap-6 p-12 text-center"
                >
                  <div className="relative">
                    <Loader2 className="w-24 h-24 animate-spin text-neon-green" />
                    <Sparkles className="w-8 h-8 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
                  </div>
                  <motion.p 
                    key={loadingMessage}
                    initial={{ y: 10, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    className="text-2xl font-bold italic"
                  >
                    {loadingMessage}
                  </motion.p>
                </motion.div>
              ) : generatedImage ? (
                <motion.div 
                  key="result"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="w-full h-full flex flex-col"
                >
                  <img 
                    src={generatedImage} 
                    alt="Clone Result" 
                    className="w-full h-full object-contain bg-white"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute bottom-6 right-6 flex gap-4">
                    <button 
                      onClick={downloadImage}
                      className="bg-brutal-black text-gallery-white p-4 hover:bg-neon-green hover:text-brutal-black transition-all flex items-center gap-2 font-bold"
                    >
                      <Download className="w-6 h-6" /> BAIXAR
                    </button>
                    <button 
                      onClick={reset}
                      className="bg-white border-4 border-brutal-black p-4 hover:bg-brutal-black hover:text-white transition-all flex items-center gap-2 font-bold"
                    >
                      <RefreshCw className="w-6 h-6" /> NOVO
                    </button>
                  </div>
                </motion.div>
              ) : (
                <div className="text-center p-12 opacity-40">
                  <ImageIcon className="w-24 h-24 mx-auto mb-4" />
                  <p className="text-xl font-bold">Aguardando sua criação...</p>
                </div>
              )}
            </AnimatePresence>

            {error && (
              <div className="absolute inset-0 bg-red-500/90 flex items-center justify-center p-8 text-center text-white">
                <div className="max-w-md space-y-4">
                  <h3 className="text-4xl">ERRO!</h3>
                  <p className="font-bold text-xl">{error}</p>
                  <button 
                    onClick={() => setError(null)}
                    className="bg-white text-brutal-black px-8 py-3 font-bold uppercase tracking-widest hover:bg-neon-green transition-colors"
                  >
                    Tentar Novamente
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="mt-8 p-6 border-4 border-brutal-black bg-neon-green/5">
            <h3 className="text-xl mb-2 flex items-center gap-2">
              <Sparkles className="w-5 h-5" /> DICA PRO
            </h3>
            <p className="text-sm font-medium">
              Para melhores resultados, use uma foto com boa iluminação e onde seu rosto e corpo estejam bem visíveis. 
              Seja específico na descrição das roupas e do ambiente!
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t-4 border-brutal-black py-12 px-4 mt-20">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-8">
          <div className="font-display text-4xl">CLONEVISION AI</div>
          <div className="flex gap-8 text-sm font-black uppercase tracking-widest">
            <a href="/privacy.html" className="hover:text-neon-green transition-colors">Privacidade</a>
            <a href="#" className="hover:text-neon-green transition-colors">Termos</a>
            <a href="mailto:negocioscsm@outlook.com" className="hover:text-neon-green transition-colors">Suporte</a>
          </div>
          <div className="text-xs opacity-50 font-mono">
            POWERED BY GEMINI 2.5 FLASH IMAGE
          </div>
        </div>
      </footer>
    </div>
  );
}
