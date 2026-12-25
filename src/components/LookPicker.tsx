// src/components/LookPicker.tsx
// the icon and the colour of a roadmap, with the banner on top as it will look.
// a sheet from the bottom on a phone, a dialog on a wide screen

import { useEffect, useRef, useState } from "react";
import type { Look, Roadmap } from "../services/api";
import { holdFocus, lockScroll } from "../services/focus";
import { ICONS, nameOf, searched, suited } from "../services/icons";
import { HUES, lookOf } from "../services/look";
import { IconCheck, IconClose } from "./icons";
import TopicBanner from "./TopicBanner";
import TopicIcon from "./TopicIcon";

interface Props {
  roadmap: Roadmap;
  onSave: (look: Look) => Promise<void>;
  onClose: () => void;
}

const LookPicker = ({ roadmap, onSave, onClose }: Props) => {
  const [look, setLook] = useState(() => lookOf(roadmap));
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const card = useRef<HTMLDivElement>(null);
  const leave = useRef(onClose);
  useEffect(() => { leave.current = busy ? () => {} : onClose; });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    card.current?.focus();
    const release = holdFocus(card.current, () => leave.current());
    const unlock = lockScroll();
    return () => { release(); unlock(); opener?.focus(); };
  }, []);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await onSave(look);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The look could not be saved. Try again.");
      setBusy(false);
    }
  };

  // what suits the topic comes first, then everything else in its order
  const first = suited(roadmap.topic);
  const icons = typed.trim() ? searched(typed) : [...first, ...ICONS.filter((icon) => !first.includes(icon))];

  return (
    <div className="dialog-wrap look-wrap">
      <div className="dialog-backdrop" aria-hidden="true" onClick={() => leave.current()} />
      <div className="dialog-card look-card" role="dialog" aria-modal="true" aria-labelledby="look-title" tabIndex={-1} ref={card}>
        <div className="look-head">
          <h2 className="title-medium" id="look-title">Icon and colour</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} disabled={busy}><IconClose size={22} /></button>
        </div>

        <TopicBanner preview topic={roadmap.topic} hue={`cell-${look.hue}`}
          done={roadmap.modules.filter((m) => m.done).length} total={roadmap.modules.length}
          icon={<TopicIcon icon={look.icon} size={152} key={look.icon} />} />

        <fieldset className="look-hues">
          <legend className="sr-only">Colour</legend>
          {HUES.map((name, i) => (
            <label key={name} className={`look-hue cell-${i + 1}`} title={name}>
              <input type="radio" name="hue" checked={look.hue === i + 1} onChange={() => setLook({ ...look, hue: i + 1 })} />
              <span className="sr-only">{name}</span>
              <span className="look-dot">{look.hue === i + 1 && <IconCheck size={18} />}</span>
            </label>
          ))}
        </fieldset>

        <input className="look-search" type="search" value={typed} onChange={(e) => setTyped(e.target.value)}
               placeholder="Search icons, for example music" aria-label="Search icons" enterKeyHint="search" />

        {icons.length === 0 ? (
          <p className="look-none" role="status">No icon matches. Try a simpler word, such as music.</p>
        ) : (
          <fieldset className="look-icons">
            <legend className="sr-only">Icon</legend>
            {icons.map((icon) => (
              <label key={icon} className="look-icon" title={nameOf(icon)}>
                <input type="radio" name="icon" checked={look.icon === icon} onChange={() => setLook({ ...look, icon })} />
                <span className="sr-only">{nameOf(icon)}</span>
                <TopicIcon icon={icon} size={44} />
              </label>
            ))}
          </fieldset>
        )}

        {error && <p className="error-text" role="alert">{error}</p>}
        <button type="button" className="btn-primary" onClick={save} disabled={busy}>{busy ? "Saving..." : "Save"}</button>
      </div>
    </div>
  );
};

export default LookPicker;
