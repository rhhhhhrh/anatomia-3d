import { speciesManifest, type SpeciesId } from "../anatomy/species/SpeciesManifest";

export function SpeciesPicker({ active, onSelect, onClose }: { active: SpeciesId; onSelect: (id: SpeciesId) => void; onClose: () => void }) {
  return <div className="speciesModal" role="dialog" aria-modal="true" aria-label="选择物种"><div className="speciesDialog">
    <header><div><small>COMPARATIVE ANATOMY</small><h2>选择物种</h2><p>只有授权与结构均明确的模型才能进入查看。</p></div><button onClick={onClose}>关闭</button></header>
    <div className="speciesGrid">{speciesManifest.map((species) => {
      const status = species.availability === "integrated" ? `${species.availableSystems.length} 系统 · ${species.assetLevel}${species.completeness === "partial" ? " · partial" : ""}` : species.availability === "blocked" ? "资源受限" : "资源准备中";
      return <button key={species.id} className={active === species.id ? "active" : ""} onClick={() => onSelect(species.id)}>
        <span className="speciesInitial">{species.commonNameEn.slice(0, 1)}</span><b>{species.commonNameZh}</b><strong>{species.commonNameEn}</strong><i>{species.scientificName}</i><small>{status}</small><em>{species.supportsVirtualDissection ? "支持虚拟解剖" : species.sourceSummary}</em>
      </button>;
    })}</div>
  </div></div>;
}
