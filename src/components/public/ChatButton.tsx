import { Sparkles } from "lucide-react";

export const ConciergeAvatar = ({ size = 20, color = "#e77817", faceColor = "#ffffff" }: { size?: number; color?: string; faceColor?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="12" cy="10" r="4.5" fill={faceColor} />
    <path d="M4 11C4 6.58 7.58 3 12 3C16.42 3 20 6.58 20 11V13" stroke={color} strokeWidth="2.2" strokeLinecap="round"/>
    <rect x="3" y="10" width="2.5" height="4.5" rx="1.25" fill={color}/>
    <rect x="18.5" y="10" width="2.5" height="4.5" rx="1.25" fill={color}/>
    <path d="M19 13V15C19 16.5 17.5 17.5 15.5 17.5H14.5" stroke={color} strokeWidth="2" strokeLinecap="round"/>
    <circle cx="14" cy="17.5" r="1.5" fill={color}/>
    <path d="M6.5 19.5C6.5 17 8.8 16 12 16C15.2 16 17.5 17 17.5 19.5" fill={faceColor} opacity="0.9"/>
  </svg>
);

export function ChatButton({open}: {open: () => void}) {
  return (
      <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 select-none">
        <button
          onClick={open}
          className="relative group flex items-center justify-center w-12 h-12 rounded-full bg-gradient-to-tr from-[#1a0e4f] via-[#28166f] to-[#1e1b4b] hover:from-[#1a0e4f] hover:to-[#28166f] shadow-xl hover:shadow-2xl hover:scale-105 active:scale-95 transition-all duration-300 border-2 border-[#e77817] cursor-pointer"
          title="AssayBiz AI Assistant"
          aria-label="Open AI Chatbot"
        >
          <div className="relative flex items-center justify-center">
            <ConciergeAvatar size={24} color="#e77817" faceColor="#ffffff" />
            <Sparkles className="w-2.5 h-2.5 text-[#e77817] absolute -top-1.5 -right-1.5 animate-pulse" />
          </div>

          {/* Delicate Live Online Ping Indicator */}
          <span className="absolute top-0 right-0 flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 border border-white dark:border-slate-900"></span>
          </span>
        </button>
      </div>
    );
}
