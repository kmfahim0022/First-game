import React from 'react';
import { Boxes, Play, RotateCcw, SlidersHorizontal, UserCheck } from 'lucide-react';
import { CharacterGender } from '../core/types';

interface MainMenuProps {
  hasSavedGame: boolean;
  selectedGender: CharacterGender;
  onStartNew: () => void;
  onContinue: () => void;
  onOpenCharacterSelect: () => void;
  onOpenSettings: () => void;
  onOpenMcpLab: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  hasSavedGame,
  selectedGender,
  onStartNew,
  onContinue,
  onOpenCharacterSelect,
  onOpenSettings,
  onOpenMcpLab,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-12 pointer-events-none bg-gradient-to-r from-slate-950/85 via-slate-950/42 to-transparent">
      <div className="flex items-center justify-between gap-4">
        <div className="text-xs font-mono-tabular tracking-widest text-cyan-300 uppercase">
          NEXORA CITY · Futuristic Open World
        </div>
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onOpenMcpLab}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-slate-900/90 border border-white/15 text-slate-100 text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Boxes className="w-4 h-4 text-amber-400" />
            <span>MCP 3D Lab</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900/90 border border-white/15 text-slate-100 text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      <div className="max-w-xl my-auto pointer-events-auto">
        {/* Bespoke inline SVG Title Lockup */}
        <svg
          viewBox="0 0 460 116"
          className="w-full max-w-md h-auto mb-4"
          role="img"
          aria-label="WEBCITY"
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
            WEBCITY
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
            NEXORA CITY · SEAMLESS METROPOLIS
          </text>
        </svg>

        <p className="text-slate-200 text-sm md:text-base leading-relaxed mb-7 max-w-md">
          Explore a massive futuristic metropolis—elevated monorails, neon commercial corridors, subterranean metro halls, and 30-floor arcology spires—while shifting gravity, space, and causality on the fly.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          {hasSavedGame && (
            <button
              type="button"
              onClick={onContinue}
              className="flex items-center gap-2.5 min-h-[48px] px-6 py-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-base tracking-wide transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Continue</span>
            </button>
          )}
          <button
            type="button"
            onClick={onStartNew}
            className={`flex items-center gap-2.5 min-h-[48px] px-6 py-3 rounded-lg font-display font-bold text-base tracking-wide transition-colors whitespace-nowrap shrink-0 ${
              hasSavedGame
                ? 'bg-slate-900/90 hover:bg-slate-800 text-slate-100 border border-white/15'
                : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
            }`}
          >
            {hasSavedGame ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
            <span>{hasSavedGame ? 'New Game' : 'Enter Nexora City'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenCharacterSelect}
            className="flex items-center gap-2 min-h-[48px] px-5 py-3 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-slate-100 border border-white/15 font-display font-semibold text-sm tracking-wide transition-colors whitespace-nowrap shrink-0"
          >
            <UserCheck className="w-4 h-4 text-amber-400" />
            <span>Character ({selectedGender === 'female' ? 'Female' : 'Male'})</span>
          </button>
        </div>
      </div>

      <div className="text-xs font-mono-tabular text-slate-300 tracking-wide">
        X Drone Scan · 1-5 Reality Rules · R / Right-Click Shift · G Reset Gravity · V Camera · P Photo Mode · T Storm · WASD Move · E/F Interact
      </div>
    </div>
  );
};
