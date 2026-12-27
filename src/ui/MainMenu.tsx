import React from 'react';
import { Play, RotateCcw, SlidersHorizontal } from 'lucide-react';

interface MainMenuProps {
  hasSavedGame: boolean;
  onStartNew: () => void;
  onContinue: () => void;
  onOpenSettings: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  hasSavedGame,
  onStartNew,
  onContinue,
  onOpenSettings,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-12 pointer-events-none bg-gradient-to-r from-slate-950/85 via-slate-950/42 to-transparent">
      <div className="flex items-center justify-between">
        <div className="text-xs font-mono-tabular tracking-widest text-cyan-300 uppercase">
          Procedural 3D Reality Manipulation Adventure
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="pointer-events-auto flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900/90 border border-white/15 text-slate-100 text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
          <span>Settings</span>
        </button>
      </div>

      <div className="max-w-xl my-auto pointer-events-auto">
        {/* Bespoke inline SVG Title Lockup */}
        <svg
          viewBox="0 0 460 116"
          className="w-full max-w-md h-auto mb-4"
          role="img"
          aria-label="PARALLAX"
        >
          <defs>
            <linearGradient id="pxAccent" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#06b6d4" />
              <stop offset="55%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
          </defs>
          <polygon points="8,16 32,16 20,54 2,54" fill="url(#pxAccent)" />
          <polygon points="24,16 46,16 36,54 20,54" fill="#f8fafc" opacity="0.88" />
          <text
            x="58"
            y="50"
            fill="#f8fafc"
            fontFamily="'Chakra Petch', sans-serif"
            fontWeight="700"
            fontSize="48"
            letterSpacing="4"
          >
            PARALLAX
          </text>
          <rect x="58" y="64" width="248" height="3" rx="1.5" fill="url(#pxAccent)" />
          <text
            x="58"
            y="90"
            fill="#e2e8f0"
            fontFamily="'Plus Jakarta Sans', sans-serif"
            fontWeight="600"
            fontSize="14"
            letterSpacing="2.4"
          >
            THE WORLD IS REAL. ITS RULES ARE NOT.
          </text>
        </svg>

        <p className="text-slate-200 text-sm md:text-base leading-relaxed mb-7 max-w-md">
          Bend space across fractured streets, walk up skyscraper walls by reassigning gravity, phase between dual realities, compress architecture, and rewind broken causality inside a modern city.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          {hasSavedGame && (
            <button
              type="button"
              onClick={onContinue}
              className="flex items-center gap-2.5 px-6 py-3.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-base tracking-wide transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Continue</span>
            </button>
          )}
          <button
            type="button"
            onClick={onStartNew}
            className={`flex items-center gap-2.5 px-6 py-3.5 rounded-lg font-display font-bold text-base tracking-wide transition-colors whitespace-nowrap shrink-0 ${
              hasSavedGame
                ? 'bg-slate-900/90 hover:bg-slate-800 text-slate-100 border border-white/15'
                : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
            }`}
          >
            {hasSavedGame ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
            <span>{hasSavedGame ? 'New Game' : 'Break the Rules'}</span>
          </button>
        </div>
      </div>

      <div className="text-xs font-mono-tabular text-slate-300 tracking-wide">
        1-5 Reality Rules · R / Right-Click Edit World · G Reset Gravity · V 1st/3rd Person · T Storm · WASD Move · E/F Interact
      </div>
    </div>
  );
};
