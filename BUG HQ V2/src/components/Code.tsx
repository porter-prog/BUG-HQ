export function Code({ label, src }: { label: string; src: string }) {
  return (
    <div className="mt-2 overflow-hidden rounded-[10px] border border-ink/15">
      <div className="bg-[#141b2a] px-3 py-1 text-xs font-bold text-[#9fb0cc]">{label}</div>
      <pre className="codeblock rounded-none">{src}</pre>
    </div>
  );
}
