import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import {
  Blocks, BookOpen, ChartNoAxesColumnIncreasing, ClipboardList, CodeXml, Cog, Laptop, MessageCircleMore, Palette, Rocket,
  Search, Users, type LucideIcon,
} from "lucide-react";
import { mascotFaceInk, type MascotFaceColor } from "../../shared/bot-avatar";
import { characterImage, colorway, CHARACTER_FACES, DOING_STATES, FACE_FOR_STATE, nextIdleBeat, type CharacterFace, type CharacterJob } from "@/lib/character";
import type { MausColor, MausState } from "@/lib/mascot";
import type { CursorAvatarHandle } from "./CursorAvatar";

/** The visor's outline in the pictures, on the 100-unit square the face is drawn in. */
const VISOR =
  "M69 36.5L72.5 37.1L74.6 38.2L76.8 40L81.4 50.5L81.7 52.2L81.7 54.6L81.4 56.1L80.2 59.3L78.9 61L77 62.5L73.4 64.3L67 66L60.2 67.5"
  + "L57 68L50.7 68.8L46.6 69L42 68.8L39.3 68.3L35.9 67L34.1 65.7L32.2 63.4L30.8 60.9L30.2 57.6L30.1 54.8L30.4 53.1L32.6 48.5L34.9 46"
  + "L37.5 44L41.8 42.2L49.4 40.2L60.2 37.8L65.6 36.8Z";
/** Where the eyes sit on the visor: their midpoint, the turn of the head, and how far apart they are. */
const FACE = { x: 59, y: 52.5, tilt: -11.6, eye: 12.2 };
/** The far eye is a little smaller: the character looks three-quarters toward the viewer. */
const FAR_EYE = 0.88;
/** Below this size a prop would be a smudge, so the character works without it. */
const PROP_MIN_PX = 28;

const PROPS: Record<CharacterJob, LucideIcon> = {
  working: Laptop,
  coding: CodeXml,
  analyzing: Search,
  automating: Cog,
  building: Blocks,
  growing: ChartNoAxesColumnIncreasing,
  learning: BookOpen,
  planning: ClipboardList,
  chatting: MessageCircleMore,
  creating: Palette,
  collaborating: Users,
  shipping: Rocket,
};

type Mark = { d: string; fill?: boolean };

const arcUp = (x: number, k: number): Mark => ({ d: `M${x - 6.5 * k} ${2.2 * k}Q${x} ${-6.2 * k} ${x + 6.5 * k} ${2.2 * k}` });
const arcDown = (x: number, k: number): Mark => ({ d: `M${x - 6 * k} ${-1.5 * k}Q${x} ${4.8 * k} ${x + 6 * k} ${-1.5 * k}` });
const flat = (x: number, k: number): Mark => ({ d: `M${x - 5.5 * k} 0L${x + 5.5 * k} 0` });
const dot = (x: number, k: number, y = 0): Mark => ({
  d: `M${x} ${y - 3.9 * k}a${3.1 * k} ${3.9 * k} 0 1 0 0.01 0Z`,
  fill: true,
});
const chevron = (x: number, k: number, pointing: 1 | -1): Mark => ({
  d: `M${x - 3.8 * k * pointing} ${-4.2 * k}L${x + 3.2 * k * pointing} 0L${x - 3.8 * k * pointing} ${4.2 * k}`,
});
const heart = (x: number, k: number): Mark => ({
  d: `M${x} ${3.8 * k}C${x - 7 * k} ${-1.5 * k} ${x - 3.5 * k} ${-6.5 * k} ${x} ${-2.5 * k}C${x + 3.5 * k} ${-6.5 * k} ${x + 7 * k} ${-1.5 * k} ${x} ${3.8 * k}Z`,
  fill: true,
});
const slant = (x: number, k: number, side: 1 | -1): Mark => ({ d: `M${x - 5.5 * k * side} ${-2.6 * k}L${x + 5 * k * side} ${1.2 * k}` });
const smile: Mark = { d: "M-3.2 8.2Q0 11 3.2 8.2" };
const openMouth = (wide: number): Mark => ({ d: `M${-wide} 7.4L${wide} 7.4Q${wide} ${12 + wide / 3} 0 ${12 + wide / 3}Q${-wide} ${12 + wide / 3} ${-wide} 7.4Z`, fill: true });
const oMouth: Mark = { d: "M0 7.2a2.2 2.6 0 1 0 0.01 0Z", fill: true };

const L = -FACE.eye, R = FACE.eye;

/** Each expression of the character sheet as lines and shapes, eyes at ±FACE.eye around the face's middle. */
function marks(face: CharacterFace): Mark[] {
  switch (face) {
    case "happy": return [arcUp(L, 1), arcUp(R, FAR_EYE)];
    case "excited": return [arcUp(L, 1.1), arcUp(R, FAR_EYE * 1.1), openMouth(3.4)];
    case "laughing": return [arcUp(L, 1), arcUp(R, FAR_EYE), openMouth(5)];
    case "wink": return [dot(L, 1), arcUp(R, FAR_EYE), smile];
    case "surprised": return [dot(L, 1.2), dot(R, FAR_EYE * 1.2), oMouth];
    case "curious": return [dot(L, 1), dot(R, FAR_EYE * 1.18)];
    case "thinking": return [flat(L, 0.8), dot(R, FAR_EYE, -1.6)];
    case "focused": return [flat(L, 1), flat(R, FAR_EYE)];
    case "determined": return [slant(L, 1, 1), slant(R, FAR_EYE, -1), dot(L, 0.6, 3), dot(R, FAR_EYE * 0.6, 3)];
    case "confused": return [chevron(L, 1, 1), dot(R, FAR_EYE)];
    case "idea": return [dot(L, 1), dot(R, FAR_EYE)];
    case "love": return [heart(L, 1), heart(R, FAR_EYE)];
    case "sleeping": return [arcDown(L, 1), arcDown(R, FAR_EYE)];
    case "relaxed": return [arcDown(L, 1), arcDown(R, FAR_EYE), smile];
    case "cool": return [];
    case "celebrating": return [chevron(L, 1, 1), chevron(R, FAR_EYE, -1), openMouth(3)];
    case "working": return [chevron(L, 1, 1), chevron(R, FAR_EYE, -1)];
    case "loading": return [];
    case "aha": return [dot(L, 1.15), dot(R, FAR_EYE * 1.15)];
    case "sad": return [slant(L, 0.9, -1), slant(R, FAR_EYE * 0.9, 1), dot(L, 0.7, 3.4), dot(R, FAR_EYE * 0.7, 3.4)];
    case "listening": return [dot(L, 1), dot(R, FAR_EYE), smile];
  }
}

/** Glyphs beside the face the sheet draws for some expressions: sleep's z, confusion's question mark, an idea's bulb. */
function extras(face: CharacterFace, ink: string): ReactNode {
  const glyph = (text: string, x: number, y: number, size: number) => (
    <text x={x} y={y} fontSize={size} fontWeight={700} fill={ink} textAnchor="middle" fontFamily="inherit">{text}</text>
  );
  switch (face) {
    case "sleeping": return <g className="character-float">{glyph("z", 5, -6, 5)}{glyph("z", 10, -10.5, 6.5)}</g>;
    case "confused": return glyph("?", 20, -5, 9);
    case "idea": return (
      <g className="character-float">
        <circle cx={18} cy={-11} r={3.4} fill={ink} />
        <rect x={16.6} y={-8} width={2.8} height={2.2} rx={0.6} fill={ink} opacity={0.8} />
      </g>
    );
    case "aha": return <path d="M17 -10L21 -14M20 -6L25 -7.5M12 -12.5L13.5 -17" stroke={ink} strokeWidth={1.8} strokeLinecap="round" />;
    case "cool": return (
      <g>
        <path d="M-19 -4.5H-4.5Q-4 3.5 -11 4Q-18.5 4 -19 -4.5ZM4.5 -4.5H17Q16.6 3.2 10.6 3.6Q4.8 3.6 4.5 -4.5ZM-4.5 -3.2H4.5" fill="#05070c" stroke={ink} strokeWidth={1.4} strokeLinejoin="round" />
        <path d="M-15.5 -2.4L-12.5 -2.4M8 -2.4L10.6 -2.4" stroke="#ffffff" strokeOpacity={0.7} strokeWidth={1.1} strokeLinecap="round" />
      </g>
    );
    case "loading": return (
      <g>
        {[-8, 0, 8].map((x, index) => <circle key={x} className="character-loading-dot" style={{ animationDelay: `${index * 160}ms` }} cx={x} cy={0} r={2.6} fill={ink} />)}
      </g>
    );
    case "listening": return <path d="M20 -4.5Q23 0 20 4.5M23.5 -7Q28 0 23.5 7" stroke={ink} strokeWidth={1.5} strokeLinecap="round" fill="none" opacity={0.85} />;
    case "celebrating": return (
      <g>
        {[[-22, -13, "#FFD166"], [24, -14, "#EF476F"], [-25, 2, "#06D6A0"], [27, 3, "#118AB2"], [18, -19, "#FFD166"]].map(([x, y, fill]) => (
          <rect key={`${x}`} x={Number(x) - 1} y={Number(y) - 1} width={2.2} height={2.2} rx={0.5} fill={String(fill)} transform={`rotate(25 ${x} ${y})`} />
        ))}
      </g>
    );
    default: return null;
  }
}

export interface CharacterAvatarProps {
  color: MausColor;
  state?: MausState;
  expression?: number;
  size?: number;
  faceColor?: MascotFaceColor | null;
  job?: CharacterJob | null;
  gaze?: { x?: number; y?: number };
  animated?: boolean;
  title?: string | null;
}

/** The IntelliAI character from its sheet: the bot's colour on its fur, an expression for every state on its visor,
 * and the prop of its job in hand while it works. */
export const CharacterAvatar = forwardRef<CursorAvatarHandle, CharacterAvatarProps>(function CharacterAvatar(
  { color, state = "idle", expression, size = 44, faceColor, job, gaze, animated = true, title },
  ref,
) {
  const id = useId().replace(/:/g, "");
  const root = useRef<HTMLSpanElement>(null);
  const [picked, setPicked] = useState<CharacterFace | null>(null);
  const still = () => !animated || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    || document.documentElement.dataset.reducedMotion === "true";
  // Life between turns: a passing mood or a glance now and then, and a reaction when someone hovers or pokes it.
  const [mood, setMood] = useState<CharacterFace | null>(null);
  const [glance, setGlance] = useState<{ x: number; y: number } | null>(null);
  const idle = state === "idle" && expression === undefined && picked === null;
  useEffect(() => {
    if (!idle || still()) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const beat = nextIdleBeat();
      timer = setTimeout(() => {
        if (beat.kind === "glance") setGlance(beat.gaze);
        else setMood(beat.face);
        timer = setTimeout(() => {
          setGlance(null);
          setMood(null);
          schedule();
        }, beat.holdMs);
      }, beat.after);
    };
    schedule();
    return () => {
      clearTimeout(timer);
      setGlance(null);
      setMood(null);
    };
  }, [idle, animated]);
  const reactTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(reactTimer.current), []);
  const react = (face: CharacterFace, hop: Keyframe[], duration: number) => {
    if (still()) return;
    if (idle) {
      setMood(face);
      clearTimeout(reactTimer.current);
      reactTimer.current = setTimeout(() => setMood(null), 1200);
    }
    root.current?.querySelector(".character-body")?.animate(hop, { duration, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" });
  };
  const onPointerEnter = () => react("excited", [
    { transform: "translateY(0) scale(1, 1)" }, { transform: "translateY(-8%) scale(0.96, 1.05)" }, { transform: "translateY(0) scale(1, 1)" },
  ], 420);
  const onPointerDown = () => react("laughing", [
    { transform: "scale(1, 1)" }, { transform: "scale(1.1, 0.88)" }, { transform: "translateY(-14%) scale(0.94, 1.08) rotate(-6deg)" },
    { transform: "translateY(0) scale(1, 1) rotate(0deg)" },
  ], 560);

  useImperativeHandle(ref, () => ({
    blink: () => {
      if (still()) return;
      for (const layer of root.current?.querySelectorAll(".character-eyes") ?? []) {
        layer.animate([{ transform: "scaleY(1)" }, { transform: "scaleY(0.12)" }, { transform: "scaleY(1)" }], { duration: 200 });
      }
    },
    spin: (durationMs = 700) => {
      if (!still()) root.current?.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: durationMs, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    },
    setExpression: (index: number) => setPicked(CHARACTER_FACES[Math.abs(index) % CHARACTER_FACES.length]!),
  }));

  const face = picked ?? (expression !== undefined ? CHARACTER_FACES[Math.abs(expression) % CHARACTER_FACES.length]! : mood ?? FACE_FOR_STATE[state]);
  const tint = colorway(color);
  // The colour picked names the visor: a black face is a dark visor with white eyes, a white face the reverse.
  const lightVisor = faceColor === "white";
  const chosenInk = mascotFaceInk(faceColor === "white" ? "black" : faceColor === "black" ? "white" : faceColor);
  const ink = chosenInk ?? tint.core;
  const glow = lightVisor ? null : chosenInk ?? tint.glow;
  const picture = characterImage(size, globalThis.devicePixelRatio ?? 1);
  const doing = DOING_STATES.has(state);
  const Prop = job && doing && size >= PROP_MIN_PX ? PROPS[job] : null;
  const prop = Math.round(Math.min(64, Math.max(14, size * 0.4)));
  const look = { x: Math.max(-1, Math.min(1, (gaze?.x ?? 0) + (glance?.x ?? 0))) * 2.4, y: Math.max(-1, Math.min(1, (gaze?.y ?? 0) + (glance?.y ?? 0))) * 1.6 };
  const drawn = marks(face);

  return (
    <span
      ref={root}
      role={title ? "img" : undefined}
      aria-label={title ?? undefined}
      aria-hidden={title ? undefined : true}
      data-character={face}
      data-doing={doing || undefined}
      data-still={animated ? undefined : ""}
      onPointerEnter={animated ? onPointerEnter : undefined}
      onPointerDown={animated ? onPointerDown : undefined}
      className="character relative inline-block shrink-0 select-none"
      style={{ width: size, height: size }}
    >
      <span className="character-body absolute inset-0">
        <svg viewBox="0 0 100 100" width={`${size}px`} height={`${size}px`} className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
          <defs>
            <filter id={`${id}-glow`} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="1.6" />
            </filter>
            <linearGradient id={`${id}-gloss`} x1="0.2" y1="0" x2="0.45" y2="1">
              <stop offset="0" stopColor="#ffffff" stopOpacity={lightVisor ? 0.5 : 0.16} />
              <stop offset="0.45" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${id}-pale`} x1="0" y1="0" x2="0.3" y2="1">
              <stop offset="0" stopColor="#FFF7F0" />
              <stop offset="1" stopColor="#E6DACF" />
            </linearGradient>
          </defs>
          {picture && <image href={picture} x={0} y={0} width={100} height={100} preserveAspectRatio="none" style={{ filter: tint.filter }} />}
          {lightVisor && <path d={VISOR} fill={`url(#${id}-pale)`} />}
          <path d={VISOR} fill={`url(#${id}-gloss)`} />
          <g className="character-face" style={{ transform: `translate(${FACE.x + look.x}px, ${FACE.y + look.y}px) rotate(${FACE.tilt}deg)` }}>
            {glow && (
              <g filter={`url(#${id}-glow)`} opacity={0.9}>
                <g className="character-eyes" stroke={glow} strokeWidth={4.8} strokeLinecap="round" strokeLinejoin="round" fill="none">
                  {drawn.map((mark, index) => <path key={index} d={mark.d} fill={mark.fill ? glow : "none"} />)}
                </g>
                {extras(face, glow)}
              </g>
            )}
            <g className="character-eyes" stroke={ink} strokeWidth={glow ? 2.3 : 3} strokeLinecap="round" strokeLinejoin="round" fill="none">
              {drawn.map((mark, index) => <path key={index} d={mark.d} fill={mark.fill ? ink : "none"} />)}
            </g>
            {extras(face, ink)}
          </g>
        </svg>
      </span>
      {Prop && (
        <span
          data-character-prop={job}
          className="character-prop absolute flex items-center justify-center rounded-full text-white"
          style={{
            width: prop,
            height: prop,
            insetInlineEnd: -prop * 0.18,
            bottom: -prop * 0.08,
            background: `radial-gradient(circle at 32% 28%, ${tint.core} 0%, ${tint.glow} 45%, color-mix(in srgb, ${tint.glow} 70%, #000000) 100%)`,
            boxShadow: `0 ${prop * 0.06}px ${prop * 0.22}px color-mix(in srgb, ${tint.glow} 45%, transparent)`,
          }}
        >
          <Prop size={Math.round(prop * 0.56)} aria-hidden="true" />
        </span>
      )}
    </span>
  );
});
