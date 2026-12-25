export function Code({ label, src, red }: { label: string; src: string; red?: boolean }) {
  return (
    <div className={`mt-2 overflow-hidden rounded-[10px] border ${red ? "border-2 border-crit shadow-[0_0_0_4px_rgba(179,18,46,0.14)]" : "border-ink/15"}`}>
      <div className={`px-3 py-1 text-xs font-bold ${red ? "bg-crit text-white" : "bg-[#141b2a] text-[#9fb0cc]"}`}>{(red ? "☎️ " : "") + label}</div>
      <pre className="codeblock rounded-none">{src}</pre>
    </div>
  );
}
