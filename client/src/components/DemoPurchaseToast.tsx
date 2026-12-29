import { useEffect, useState } from "react";
import { CheckCircle2, X } from "lucide-react";
const examples = [
  { name: "Ana M.", city: "Maputo" }, { name: "Carlos J.", city: "Matola" },
  { name: "Marta S.", city: "Beira" }, { name: "João P.", city: "Nampula" },
  { name: "Lúcia C.", city: "Xai-Xai" }, { name: "Daniel F.", city: "Chimoio" },
];
export default function DemoPurchaseToast() {
  const [index, setIndex] = useState(-1);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const first = window.setTimeout(() => { setIndex(0); setVisible(true); }, 9000);
    const interval = window.setInterval(() => {
      setVisible(false);
      window.setTimeout(() => { setIndex(Math.floor(Math.random() * examples.length)); setVisible(true); }, 450);
    }, 18000);
    return () => { window.clearTimeout(first); window.clearInterval(interval); };
  }, []);
  if (!visible || index < 0) return null;
  const example = examples[index];
  return (
    <aside aria-live="polite" className="fixed bottom-4 left-4 z-[60] w-[min(340px,calc(100vw-2rem))] rounded-2xl border border-black/10 bg-white p-4 shadow-xl">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#eaf5ed] text-[#24834b]"><CheckCircle2 className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[#181816]">Exemplo de primeira compra</p>
          <p className="mt-1 text-xs text-black/60">{example.name} · {example.city}</p>
          <span className="mt-2 inline-flex rounded-full bg-[#fff4e8] px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-[#9b5b20]">Demonstração</span>
        </div>
        <button type="button" aria-label="Fechar notificação" onClick={() => setVisible(false)} className="rounded-full p-1 text-black/40 hover:bg-black/5"><X className="h-4 w-4" /></button>
      </div>
    </aside>
  );
}
