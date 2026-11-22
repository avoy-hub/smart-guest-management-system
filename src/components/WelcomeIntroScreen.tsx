import React from 'react';
import { motion } from 'motion/react';

interface WelcomeIntroScreenProps {
  onEnter: () => void;
}

export const WelcomeIntroScreen: React.FC<WelcomeIntroScreenProps> = ({ onEnter }) => {
  return (
    <motion.div
      key="welcome-intro"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.02 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-50 flex min-h-dvh w-full items-center justify-center overflow-hidden bg-slate-950 px-6"
    >
      {/* Full-screen BAUST campus building background */}
      <img
        src="/assets/aistudio/WhatsApp_Image_2026-11-21_at_2.10.16_AM_ad644043.jpeg"
        alt="BAUST campus building"
        className="absolute inset-0 h-full w-full object-cover object-[55%_45%]"
      />

      {/* Dark gradient & center vignette overlay for crisp text contrast */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-slate-950/65 via-slate-950/55 to-slate-950/75"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(2,6,23,0.48)_0%,transparent_70%)]"
      />

      <div className="relative z-10 flex max-w-4xl flex-col items-center text-center">
        <motion.h1
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          className="font-display bg-gradient-to-r from-white via-cyan-100 to-teal-200 bg-clip-text pb-2 text-4xl font-extrabold leading-tight tracking-tight text-transparent drop-shadow-[0_4px_24px_rgba(2,6,23,0.75)] sm:text-5xl md:text-6xl lg:text-7xl"
        >
          Welcome to our Campus
        </motion.h1>

        <motion.button
          type="button"
          onClick={onEnter}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.98 }}
          className="mt-8 inline-flex min-h-[48px] min-w-[148px] cursor-pointer items-center justify-center rounded-xl bg-gradient-to-r from-[#2563EB] to-teal-600 px-8 py-3 text-sm font-bold tracking-widest text-white shadow-xl shadow-slate-950/50 ring-1 ring-white/25 transition-shadow hover:shadow-2xl hover:shadow-blue-500/35 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:text-base"
        >
          ENTER
        </motion.button>
      </div>
    </motion.div>
  );
};
