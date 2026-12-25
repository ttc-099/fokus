// src/components/CreateRoadmap.tsx
// the topic box: the check of the topic, the wait while the path is written,
// and the way into the new roadmap

import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../services/api";
import { roadmapsChanged } from "../services/events";
import { focusables, holdFocus } from "../services/focus";
import { suited } from "../services/icons";
import { IconPlus } from "./icons";
import TopicIcon from "./TopicIcon";

const SUGGESTIONS = ["watercolour painting", "guitar basics", "chess openings", "sourdough baking"];

const CreateRoadmap = ({ placeholder }: { placeholder: string }) => {
  const navigate = useNavigate();
  const [topic, setTopic] = useState("");
  // the box is locked from the first submit (the topic check) until the
  // roadmap opens or the gate answers, so a second tap cannot start a second run
  const [phase, setPhase] = useState<"idle" | "checking" | "creating">("idle");
  const busy = phase !== "idle";
  const [error, setError] = useState("");
  // which pipeline stage to name while generating (research, write, check)
  const [genStep, setGenStep] = useState(0);
  // set when the topic gate rejects the input
  const [gate, setGate] = useState<{ message: string; suggestions: string[] } | null>(null);
  const gatePanel = useRef<HTMLDivElement>(null);
  const topicBox = useRef<HTMLInputElement>(null);
  const here = useRef(true);
  // the run on the screen. an answer that belongs to another one was cancelled
  const run = useRef("");
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  // the topic check panel holds the keyboard until it is answered, then the box has it back
  const closeGate = () => {
    setGate(null);
    topicBox.current?.focus();
  };
  useEffect(() => {
    if (!gate) return;
    focusables(gatePanel.current)[0]?.focus();
    return holdFocus(gatePanel.current, closeGate);
  }, [gate]);

  // while generating, walk the three real pipeline stages so the wait is not a blank spin
  useEffect(() => {
    if (phase !== "creating") {
      setGenStep(0);
      return;
    }
    const id = setInterval(() => setGenStep((n) => (n < 2 ? n + 1 : n)), 1400);
    return () => clearInterval(id);
  }, [phase]);

  const cancel = () => {
    // the server stops writing, and takes the roadmap back if it was saved a moment ago
    if (phase === "creating") api.cancelRoadmap(run.current).catch(() => {});
    run.current = "";
    setPhase("idle");
    topicBox.current?.focus();
  };

  const createWith = async (topicToUse: string) => {
    const mine = `${Date.now()}-${Math.random()}`;
    run.current = mine;
    setError("");
    setGate(null);
    setPhase("creating");
    try {
      const roadmap = await api.createRoadmap(topicToUse, mine);
      if (run.current !== mine) return;
      roadmapsChanged();
      // whoever has gone elsewhere in the meantime stays there, and finds it in the list
      if (here.current) navigate(`/roadmap/${roadmap.id}`);
    } catch (err) {
      if (run.current !== mine) return;
      // refusals with suggestions open the did-you-mean panel
      if (err instanceof ApiError && err.suggestions) {
        setGate({ message: err.message, suggestions: err.suggestions });
      } else {
        setError(err instanceof Error ? err.message : "Generation failed, try again");
      }
      setPhase("idle");
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    const trimmed = topic.trim();
    const mine = `${Date.now()}-${Math.random()}`;
    run.current = mine;
    setPhase("checking");
    // gate first: block key spam before it costs an ai call
    try {
      const check = await api.validateTopic(trimmed);
      if (run.current !== mine) return;
      if (!check.ok) {
        setGate({ message: "We did not recognise that topic", suggestions: check.suggestions });
        setPhase("idle");
        return;
      }
    } catch {
      // gate unavailable: let the create endpoint decide
      if (run.current !== mine) return;
    }
    await createWith(trimmed);
  };

  return (
    <>
      <form className="new-roadmap-form" onSubmit={create}>
        <input
          ref={topicBox}
          className="text-field"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder={placeholder}
          readOnly={busy}
          maxLength={80}
          aria-label="Topic to learn"
        />
        <button type="submit" className="btn-primary" disabled={busy || topic.trim().length < 2}>
          {busy ? <span className="spinner" aria-hidden="true" /> : <IconPlus size={17} />}
          {phase === "checking" ? "Checking..." : phase === "creating" ? "Generating..." : "New roadmap"}
        </button>
      </form>
      {!busy && (
        <div className="try-row">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="assist-chip" onClick={() => setTopic(s)}>
              <TopicIcon icon={suited(s)[0]} size={24} />{s}
            </button>
          ))}
        </div>
      )}
      {busy && (
        <div className="gen-wait">
          <span className="spinner lg" aria-hidden="true" />
          <span className="gen-wait-text" role="status">
            <span className="gen-wait-title">
              {phase === "checking" ? "Checking your topic"
                : ["Researching your topic", "Writing the modules", "Checking the sequence"][genStep]}
            </span>
            <span className="gen-wait-sub">
              Building a path for "{topic.trim()}", this usually takes a few seconds.
            </span>
          </span>
          <button type="button" className="btn-ghost gen-wait-cancel" onClick={cancel}>Cancel</button>
        </div>
      )}
      {error && <p className="error-text" role="alert">{error}</p>}

      {gate && (
        <div className="gate-panel" role="alertdialog" aria-label="topic check" ref={gatePanel}>
          <p className="gate-title">{gate.message}</p>
          {gate.suggestions.length > 0 ? (
            <>
              <p className="gate-sub">Did you mean any of these?</p>
              <div className="gate-chips">
                {gate.suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="gate-chip"
                    disabled={busy}
                    onClick={() => { setTopic(s); createWith(s); }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="gate-sub">Try typing a real topic, like "python" or "cooking"</p>
          )}
          <button type="button" className="btn-ghost gate-cancel" onClick={closeGate}>
            Cancel
          </button>
        </div>
      )}
    </>
  );
};

export default CreateRoadmap;
