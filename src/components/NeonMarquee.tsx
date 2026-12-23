interface NeonMarqueeProps {
  items: readonly string[];
}

const ANIMATED_HIGHLIGHT_ITEMS = new Set([
  'OK Estehtian PATI',
  'Platform AUTOTIKTOK',
  'A. AUTOTIKTOK CORE',
  'B. AUTOTIKTOK STUDIO',
  'C. AUTOTIKTOK AUTOMATION',
]);

export function NeonMarquee({ items }: NeonMarqueeProps) {
  const safeItems = items.length > 0 ? items : ['AUTOTIKTOK'];

  const renderTrack = (copyIndex: number) => (
    <div
      key={copyIndex}
      aria-hidden={copyIndex === 1}
      className="flex items-center gap-8 pr-8 shrink-0"
    >
      {safeItems.map((text, idx) => {
        const isHighlighted = ANIMATED_HIGHLIGHT_ITEMS.has(text);
        return (
          <span key={`${copyIndex}-${idx}`} className="inline-flex items-center gap-8 whitespace-nowrap">
            <span
              className={`text-xs font-mono tracking-wider ${
                isHighlighted ? 'font-extrabold animated-rainbow-text' : 'font-semibold neon-text-gradient'
              }`}
              style={isHighlighted ? { animationDelay: `${(idx % 5) * -0.42}s` } : undefined}
            >
              {text}
            </span>
            <span
              aria-hidden="true"
              className="text-cyan-300/70 text-xs select-none"
            >
              ✦
            </span>
          </span>
        );
      })}
    </div>
  );

  return (
    <div className="neon-marquee-container relative w-full overflow-hidden border-y border-cyan-500/30 bg-[#070b17]/90 py-2.5">
      <div className="pointer-events-none absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-[#05070e] to-transparent z-10" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-[#05070e] to-transparent z-10" />
      <div className="animate-neon-marquee">
        {renderTrack(0)}
        {renderTrack(1)}
      </div>
    </div>
  );
}
