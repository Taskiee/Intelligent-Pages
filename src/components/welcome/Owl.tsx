import type { Act } from "@/lib/welcome";

/** The logo's owl, drawn in parts so it can move. Same outline as public/icon-owl-*.svg. */
export const INK = "#00131e";
export const TEAL = "#1ba3bb";

export type Mood = "" | "yes" | "no" | "spin" | "hop";

const BODY = "M10 80C3 94 1.5 107 1.5 119C1.5 160 30 194 62 221C76 232 88 242 96.5 251.5H114C122 242 134 232 148.500 221C180.500 194 209 160 209 119C209 107 207.500 94 200.500 80Z";
const BELLY = "M14 99C12 106 11.500 112 11.500 119C11.500 143 21 163 36.500 180.500C47 170 54 157 59.500 140C59 160 55 178 49 193C64 205 84 211.500 105.250 211.500C126.500 211.500 146.500 205 161.500 193C155.500 178 151.500 160 151 140C156.500 157 163.500 170 174 180.500C189.500 163 199 143 199 119C199 112 198.500 106 196.500 99L105 70Z";
const HEAD = "M3 22.500C24 22 44 21.500 64.500 23C78 17.500 91 15 105.250 15C119.500 15 132.500 17.500 146 23C166.500 21.500 186.500 22 207.500 22.500C208.500 32 201 39 190 39.500C197 52 200 66 201 79C201 90 199 96 196.500 99C184 119 160 129 135 127C126 126 119 124 113 122.500C115 129 111 137 105.250 138.500C99.500 137 95.500 129 97.500 122.500C91.500 124 84.500 126 75.500 127C50.500 129 26.500 119 14 99C11.500 96 9.500 90 9.500 79C10.500 66 13.500 52 20.500 39.500C9.500 39 2 32 3 22.500Z";
const WING = "M-7 -4C-16 24 -12 58 6 84C18 62 22 26 9 -5C4 -10 -4 -10 -7 -4Z";

type Props = { act: Act; mood?: Mood; /** Left out when CSS moves them, as in the menu logo. */ pupils?: React.RefObject<SVGGElement>[]; ball?: React.RefObject<SVGGElement>; viewBox?: string; className?: string };
export default function Owl({ act, mood = "", pupils, ball, viewBox = "-60 -92 330 356", className }: Props) {
  return (
    <svg viewBox={viewBox} className={className} data-act={act} data-mood={mood} aria-hidden>
      <ellipse className="owl-ground" cx="105.250" cy="255.500" rx="64" ry="4.700" fill={INK} />
      <g className="owl-body">
        <g transform="translate(18 112)"><path className="owl-wing owl-wing-left" d={WING} fill={INK} /></g>
        <g transform="translate(192.500 112)"><g className="owl-wing owl-wing-right"><path d={WING} fill={INK} /><g className="owl-pencil" transform="translate(5 80) rotate(150)"><path d="M-4 -30H4V6L0 15L-4 6Z" fill="#ffd24d" /><path d="M-4 6H4L0 15Z" fill="#fff" /><path d="M-1.500 11.500H1.500L0 15Z" fill={INK} /></g></g></g>
        <path d={BODY} fill={INK} />
        <path d={BELLY} fill={TEAL} />
        <g className="owl-head">
          <path d={HEAD} fill={INK} />
          <g className="owl-face">
            {[64, 146.500].map((x, i) => (
              <g key={x} transform={`translate(${x} 76.500)`}>
                <circle r="41.500" fill="#fff" />
                <g ref={pupils?.[i]} className="owl-pupil"><circle cx={i ? -1 : 1.5} cy="2" r="18" fill={INK} /><circle cx={i ? 7 : -5.5} cy="-12" r="8.500" fill="#fff" /></g>
                <path className="owl-lid" d="M-43 -43H43V0A43 43 0 0 1 -43 0Z" fill={INK} />
              </g>
            ))}
          </g>
        </g>
        <g className="owl-book">
          <path d="M105 176C88 164 62 162 40 168V222C62 216 88 218 105 230C122 218 148 216 170.500 222V168C148 162 122 164 105 176Z" fill="#fff" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
          <path d="M105 176V230" stroke={INK} strokeWidth="3" />
          <path className="owl-lines" d="M52 180C66 177 82 179 94 185M52 192C66 189 82 191 94 197M52 204C66 201 82 203 94 209M116 185C128 179 144 177 158 180M116 197C128 191 144 189 158 192M116 209C128 203 144 201 158 204" stroke={INK} strokeOpacity=".28" strokeWidth="4" strokeLinecap="round" fill="none" />
          <path className="owl-reading" d="M52 180C66 177 82 179 94 185" stroke="#ffbf1f" strokeWidth="6" strokeLinecap="round" fill="none" />
          <path className="owl-page" d="M105 176C122 164 148 162 170.500 168V222C148 216 122 218 105 230Z" fill="#fff" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
        </g>
      </g>
      <g className="owl-sound" fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round"><path d="M222 62A24 24 0 0 1 222 94" /><path d="M234 48A44 44 0 0 1 234 108" /><path d="M246 34A64 64 0 0 1 246 122" /></g>
      <g ref={ball} className="owl-ball" transform="translate(105 0)"><circle r="15" fill="#fff" stroke={INK} strokeWidth="4" /><path d="M0 -7L6.700 -2.200L4.100 5.700H-4.100L-6.700 -2.200Z" fill={INK} /><path d="M0 -7V-14M6.700 -2.200L13 -4.500M4.100 5.700L8 11.500M-4.100 5.700L-8 11.500M-6.700 -2.200L-13 -4.500" stroke={INK} strokeWidth="2.500" /></g>
    </svg>
  );
}
