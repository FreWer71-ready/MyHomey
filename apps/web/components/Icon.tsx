// Ikoner: platta, färgade symboler i samma stil som vädersymbolerna (WeatherIcon),
// med lätta animationer (.wx-* i globals.css). Rena kontrollikoner är linjeikoner.

const C = {
  sun: '#FFC21A', ray: '#FFB000', orange: '#FF8A3D', red: '#F0503C', green: '#34C27A',
  blue: '#4FA3FF', violet: '#8B5CF6', teal: '#2BB5C4', cloud: '#EEF2F8', grey: '#C5CFDD',
  dark: '#5B6478', wood: '#C98A5A', moon: '#FFE08A',
};

const FLAT = {
  // Snabbval med egna färger/symboler (iconFor i ActionTiles).
  bajen: (
    <>
      <path d="M12 2.5 20 5v6.5c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10V5z" fill="#00A651" />
      <rect x={7.4} y={4.2} width={2.6} height={13.5} fill="#FFFFFF" />
      <rect x={14} y={4.2} width={2.6} height={13.5} fill="#FFFFFF" />
    </>
  ),
  sweden: (
    <>
      <rect x={2} y={5} width={20} height={14} rx={2} fill="#006AA7" />
      <rect x={7} y={5} width={3} height={14} fill="#FECC00" />
      <rect x={2} y={10.5} width={20} height={3} fill="#FECC00" />
    </>
  ),
  villa: (
    <>
      <path d="M12 2.5a9.5 9.5 0 0 0 0 19z" fill="#2BB5C4" />
      <path d="M12 2.5a9.5 9.5 0 0 1 0 19z" fill="#7A1F3D" />
    </>
  ),
  forsale: (
    <>
      <path d="M2.5 12 9 6.5l6.5 5.5v8.5h-13z" fill={C.grey} />
      <rect x={7.3} y={15} width={3.4} height={5.5} fill={C.wood} />
      <rect x={18} y={6} width={1.6} height={15} rx={0.8} fill={C.wood} />
      <rect className="wx-twinkle" x={14.5} y={7.5} width={8} height={5} rx={1} fill={C.red} />
      <path d="M16 10h5" stroke="#FFFFFF" strokeWidth={1.2} strokeLinecap="round" />
    </>
  ),
  toggle: (
    <>
      <rect x={2} y={7} width={20} height={10} rx={5} fill={C.green} />
      <circle cx={17} cy={12} r={3.6} fill="#FFFFFF" />
    </>
  ),
  clean: (
    <>
      <path d="M8.6 9.5h6.8l1.1 11.5H7.5z" fill={C.teal} />
      <rect x={9.6} y={5.2} width={4.8} height={4.3} rx={0.8} fill={C.grey} />
      <path d="M14.4 5.8h3.3l-1.3 2.2h-2z" fill={C.grey} />
      <rect x={9.8} y={12.5} width={4.4} height={5} rx={0.8} fill="#FFFFFF" opacity={0.35} />
      <path className="wx-twinkle" d="M19.6 2.6l.55 1.45 1.45.55-1.45.55-.55 1.45-.55-1.45-1.45-.55 1.45-.55z" fill={C.sun} />
      <path className="wx-twinkle" style={{ animationDelay: '0.8s' }} d="M4.4 11.4l.42 1.08 1.08.42-1.08.42-.42 1.08-.42-1.08-1.08-.42 1.08-.42z" fill={C.cloud} />
    </>
  ),
  evening: (
    <>
      <path d="M5 16a7 7 0 0 1 14 0z" fill={C.orange} />
      <path d="M12 4.5v2.2M5 7.8l1.5 1.5M19 7.8l-1.5 1.5" fill="none" stroke={C.ray} strokeWidth={1.8} strokeLinecap="round" />
      <path d="M2.5 16h19" fill="none" stroke={C.ray} strokeWidth={1.8} strokeLinecap="round" />
      <path d="M6 19.2h12M8.5 22h7" fill="none" stroke={C.violet} strokeWidth={1.8} strokeLinecap="round" />
    </>
  ),
  tvsofa: (
    <>
      <rect x={6} y={2.5} width={12} height={8} rx={1.3} fill={C.dark} />
      <rect x={7} y={3.5} width={10} height={6} rx={0.7} fill={C.blue} />
      <path className="wx-twinkle" d="M11 5l2.6 1.5L11 8z" fill={C.cloud} />
      <rect x={5} y={13} width={14} height={5} rx={1.8} fill="#A78BFA" />
      <rect x={3} y={15} width={3.5} height={6} rx={1.5} fill={C.violet} />
      <rect x={17.5} y={15} width={3.5} height={6} rx={1.5} fill={C.violet} />
      <rect x={6} y={16.5} width={12} height={4} rx={1.2} fill={C.violet} />
    </>
  ),
  toggleOff: (
    <>
      <rect x={2} y={7} width={20} height={10} rx={5} fill={C.dark} />
      <circle cx={7} cy={12} r={3.6} fill={C.grey} />
    </>
  ),
  home: (
    <>
      <path d="M5 11 12 5l7 6v9H5z" fill={C.cloud} />
      <path d="M2.8 11.6 12 3.8l9.2 7.8" fill="none" stroke={C.red} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
      <rect x={10.3} y={14} width={3.4} height={6} rx={0.8} fill={C.wood} />
    </>
  ),
  rooms: (
    <>
      <rect className="wx-pop" x={3} y={3} width={8} height={8} rx={2.2} fill={C.blue} />
      <rect className="wx-pop" style={{ animationDelay: '0.5s' }} x={13} y={3} width={8} height={8} rx={2.2} fill={C.sun} />
      <rect className="wx-pop" style={{ animationDelay: '1.5s' }} x={3} y={13} width={8} height={8} rx={2.2} fill={C.green} />
      <rect className="wx-pop" style={{ animationDelay: '1s' }} x={13} y={13} width={8} height={8} rx={2.2} fill={C.violet} />
    </>
  ),
  bolt: <path className="wx-flash" d="M13.5 2 4.5 13.5h6.2L9.5 22l9-11.5h-6.2z" fill={C.sun} />,
  chart: (
    <>
      <rect className="wx-grow" x={4} y={12} width={4} height={8} rx={1.2} fill={C.blue} />
      <rect className="wx-grow" style={{ animationDelay: '0.4s' }} x={10} y={6} width={4} height={14} rx={1.2} fill={C.green} />
      <rect className="wx-grow" style={{ animationDelay: '0.8s' }} x={16} y={9} width={4} height={11} rx={1.2} fill={C.sun} />
      <rect x={2.5} y={20} width={19} height={1.8} rx={0.9} fill={C.grey} />
    </>
  ),
  heart: <path className="wx-flash" d="M12 20.8s-7.6-4.7-9.6-9.4C1.1 8.3 3.1 4.8 6.5 4.8c2 0 3.6 1.1 5.5 3.3 1.9-2.2 3.5-3.3 5.5-3.3 3.4 0 5.4 3.5 4.1 6.6-2 4.7-9.6 9.4-9.6 9.4z" fill="#F0525B" />,
  bell: (
    <g className="wx-swing" style={{ transformOrigin: '12px 3px' }}>
      <path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z" fill={C.sun} />
      <circle cx={12} cy={20.2} r={2} fill={C.orange} />
      <rect x={11} y={2} width={2} height={2.5} rx={1} fill={C.ray} />
    </g>
  ),
  play: (
    <>
      <circle cx={12} cy={12} r={9.5} fill={C.cloud} />
      <path className="wx-twinkle" d="M10 7.8v8.4l6.5-4.2z" fill={C.teal} />
    </>
  ),
  // Kalender: bladet med en dag som pulserar.
  calendar: (
    <>
      <rect x={3} y={4.5} width={18} height={16.5} rx={3} fill={C.cloud} />
      <path d="M3 9.5V7.5a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2z" fill={C.red} />
      <rect x={7} y={2.5} width={2} height={4} rx={1} fill={C.dark} />
      <rect x={15} y={2.5} width={2} height={4} rx={1} fill={C.dark} />
      <rect x={6} y={12} width={3} height={2.6} rx={0.6} fill={C.grey} />
      <rect className="wx-pop" x={10.5} y={12} width={3} height={2.6} rx={0.6} fill={C.violet} />
      <rect x={15} y={12} width={3} height={2.6} rx={0.6} fill={C.grey} />
      <rect x={6} y={16} width={3} height={2.6} rx={0.6} fill={C.grey} />
      <rect x={10.5} y={16} width={3} height={2.6} rx={0.6} fill={C.grey} />
    </>
  ),
  // Tåg framifrån som kommer mot en: vaggar lätt, strålkastarna blinkar och sliprarna rusar förbi under.
  train: (
    <>
      <path d="M9.5 17.5 6 23M14.5 17.5 18 23" fill="none" stroke={C.grey} strokeWidth={1.4} strokeLinecap="round" />
      {[0, 0.3, 0.6].map((d) => (
        <path key={d} className="wx-track" style={{ animationDelay: `-${d}s` }} d="M8.6 19.6h6.8" stroke={C.wood} strokeWidth={1.3} strokeLinecap="round" />
      ))}
      <g className="wx-rock">
        <rect x={5} y={2.5} width={14} height={15} rx={4} fill={C.blue} />
        <rect x={7} y={5} width={10} height={5.5} rx={1.4} fill={C.cloud} />
        <circle className="wx-twinkle" cx={8.6} cy={14} r={1.3} fill={C.sun} />
        <circle className="wx-twinkle" style={{ animationDelay: '1.5s' }} cx={15.4} cy={14} r={1.3} fill={C.sun} />
      </g>
    </>
  ),
  // Väg i perspektiv: mittlinjen rullar mot betraktaren och en bil (bakifrån, röda bakljus) åker på vägen.
  road: (
    <>
      <path d="M10 2.5h4l7.5 20h-19z" fill={C.dark} />
      {[0, 0.45].map((d) => (
        <path key={d} className="wx-lane" style={{ animationDelay: `-${d}s` }} d="M12 4.5v2" stroke={C.sun} strokeWidth={1.3} strokeLinecap="round" />
      ))}
      <g className="wx-rock">
        <rect x={7.6} y={19.2} width={2.2} height={2.4} rx={0.6} fill="#1B2230" />
        <rect x={14.2} y={19.2} width={2.2} height={2.4} rx={0.6} fill="#1B2230" />
        <path d="M8.8 14l1.3-3.3h3.8l1.3 3.3z" fill={C.blue} />
        <path d="M9.9 13.6l.8-2.3h2.6l.8 2.3z" fill={C.cloud} opacity={0.85} />
        <rect x={6.4} y={13.6} width={11.2} height={6} rx={1.8} fill={C.blue} />
        <rect x={7.4} y={15.2} width={2.4} height={1.3} rx={0.5} fill="#FF2D2D" />
        <rect x={14.2} y={15.2} width={2.4} height={1.3} rx={0.5} fill="#FF2D2D" />
        <rect x={10.6} y={17.4} width={2.8} height={1} rx={0.3} fill={C.cloud} opacity={0.7} />
      </g>
    </>
  ),
  // Vinglas: vinet gungar, små bubblor stiger, glaset glimmar.
  wine: (
    <>
      <path d="M6.5 2.8h11l-.7 5.6a4.8 4.8 0 0 1-9.6 0z" fill={C.cloud} opacity={0.3} />
      <path className="wx-slosh" d="M7.1 6.2c1.6-.6 3.2.6 4.9 0s3.3-.6 4.9 0l-.3 2.2a4.6 4.6 0 0 1-9.2 0z" fill={C.red} />
      <circle className="wx-rise" cx={10.6} cy={9} r={0.55} fill={C.cloud} />
      <circle className="wx-rise" style={{ animationDelay: '1.1s' }} cx={13.3} cy={9.4} r={0.45} fill={C.cloud} />
      <path className="wx-twinkle" d="M15.6 3.8l.5 1.6" stroke={C.cloud} strokeWidth={1.1} strokeLinecap="round" />
      <path d="M12 13.3V19.4M8.4 20.6h7.2" fill="none" stroke={C.grey} strokeWidth={1.8} strokeLinecap="round" />
    </>
  ),
  star: (
    <>
      <path className="wx-glint" d="M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.6l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" fill={C.sun} stroke={C.ray} strokeWidth={1} strokeLinejoin="round" />
      <path className="wx-twinkle" d="M20 2.5v3M18.5 4h3" stroke={C.cloud} strokeWidth={1.4} strokeLinecap="round" />
    </>
  ),
  // Kommunen: vägarbete (avspärrning + kon). roadwork = blinkande lampa och gungande kon; roadworkStill = stilla.
  roadwork: (
    <>
      <rect x={2} y={9} width={13} height={4.5} rx={1} fill={C.cloud} />
      <path d="M4 9 2.5 13.5M8 9l-1.5 4.5M12 9l-1.5 4.5" stroke={C.orange} strokeWidth={2} />
      <path d="M4 13.5V21M13 13.5V21" stroke={C.dark} strokeWidth={1.6} strokeLinecap="round" />
      <g className="wx-bob">
        <path d="M17 8.5h3l2.5 11h-8z" fill={C.orange} />
        <path d="M16.2 12.5h4.6M15.6 15.7h5.8" stroke={C.cloud} strokeWidth={1.3} />
        <rect x={13.5} y={19.5} width={10} height={2} rx={0.8} fill={C.dark} />
      </g>
      <circle className="wx-blink" cx={18.5} cy={6} r={1.8} fill={C.sun} />
    </>
  ),
  roadworkStill: (
    <>
      <rect x={2} y={9} width={13} height={4.5} rx={1} fill={C.cloud} />
      <path d="M4 9 2.5 13.5M8 9l-1.5 4.5M12 9l-1.5 4.5" stroke={C.orange} strokeWidth={2} />
      <path d="M4 13.5V21M13 13.5V21" stroke={C.dark} strokeWidth={1.6} strokeLinecap="round" />
      <g>
        <path d="M17 8.5h3l2.5 11h-8z" fill={C.orange} />
        <path d="M16.2 12.5h4.6M15.6 15.7h5.8" stroke={C.cloud} strokeWidth={1.3} />
        <rect x={13.5} y={19.5} width={10} height={2} rx={0.8} fill={C.dark} />
      </g>
      <circle cx={18.5} cy={6} r={1.8} fill={C.sun} />
    </>
  ),
  // Polisen: blåljus. siren = roterar (strålar växlar höger/vänster, kupolen pulserar); sirenOff = släckt.
  siren: (
    <>
      <path className="siren-l" d="M4.5 9.5 1.5 8M4 13H1M4.5 16.5l-3 1.5" stroke={C.blue} strokeWidth={1.8} strokeLinecap="round" />
      <path className="siren-r" d="M19.5 9.5l3-1.5M20 13h3M19.5 16.5l3 1.5" stroke={C.blue} strokeWidth={1.8} strokeLinecap="round" />
      <path className="siren-dome" d="M6 17v-4a6 6 0 0 1 12 0v4z" fill={C.blue} />
      <path className="siren-sweep" d="M9 16v-3.5a3 3 0 0 1 1.5-2.6" fill="none" stroke="#DCEBFF" strokeWidth={1.6} strokeLinecap="round" />
      <rect x={4} y={17} width={16} height={3.5} rx={1.2} fill={C.dark} />
    </>
  ),
  sirenOff: (
    <>
      <path d="M6 17v-4a6 6 0 0 1 12 0v4z" fill={C.grey} opacity={0.55} />
      <path d="M9 16v-3.5a3 3 0 0 1 1.5-2.6" fill="none" stroke={C.cloud} strokeWidth={1.6} strokeLinecap="round" opacity={0.6} />
      <rect x={4} y={17} width={16} height={3.5} rx={1.2} fill={C.dark} />
    </>
  ),
  // Larm med nytt att se: röd klocka som skakar ivrigt, ljudvågor blinkar.
  bellAlert: (
    <>
      <g className="wx-shake" style={{ transformOrigin: '12px 3px' }}>
        <path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z" fill={C.red} />
        <circle cx={12} cy={20.2} r={2} fill={C.orange} />
        <rect x={11} y={2} width={2} height={2.5} rx={1} fill={C.red} />
      </g>
      <path className="wx-blink" d="M3.5 7.5a9 9 0 0 1 2.5-4M20.5 7.5a9 9 0 0 0-2.5-4" fill="none" stroke={C.red} strokeWidth={1.8} strokeLinecap="round" />
    </>
  ),
  thermo: (
    <>
      <path d="M9.5 4.5a2.5 2.5 0 0 1 5 0v9.2a4.5 4.5 0 1 1-5 0z" fill={C.cloud} />
      <rect x={11} y={8} width={2} height={8} rx={1} fill={C.red} />
      <circle cx={12} cy={17.3} r={2.6} fill={C.red} />
    </>
  ),
  drop: (
    <>
      <g className="wx-bob">
        <path d="M12 2.5s-6.5 7-6.5 11.8a6.5 6.5 0 0 0 13 0C18.5 9.5 12 2.5 12 2.5z" fill={C.blue} />
        <path d="M9 14.5a3.2 3.2 0 0 0 2.2 3" fill="none" stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" opacity={0.8} />
      </g>
      <ellipse className="wx-ripple" cx={12} cy={22.3} rx={5} ry={1} fill="none" stroke={C.blue} strokeWidth={1} />
    </>
  ),
  bulb: (
    <>
      <circle className="wx-twinkle" cx={12} cy={9.5} r={8} fill={C.sun} opacity={0.35} />
      <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V17h5.2v-1.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z" fill={C.sun} />
      <rect x={9.4} y={17.6} width={5.2} height={2} rx={0.8} fill={C.grey} />
      <rect x={10.2} y={20.2} width={3.6} height={1.6} rx={0.8} fill={C.dark} />
    </>
  ),
  /** Dröm (t.ex. "Ulrikas dröm"): moln med gnistrande stjärnor. */
  dream: (
    <>
      <path d="M7 19.5a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 11.5a3.5 3.5 0 0 1 .5 8H7z" fill="#C9D8EA" />
      <path d="M17.5 2.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill={C.sun} />
      <path d="M5.5 4l.55 1.35L7.4 5.9l-1.35.55L5.5 7.8l-.55-1.35L3.6 5.9l1.35-.55z" fill={C.sun} />
    </>
  ),
  /** Automatisk belysning: glödlampa med ett A i en bricka. */
  bulbAuto: (
    <>
      <path d="M11 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V17h5.2v-1.2c0-.8.4-1.5 1-2A6 6 0 0 0 11 3z" fill={C.sun} />
      <rect x={8.4} y={17.6} width={5.2} height={2} rx={0.8} fill={C.grey} />
      <rect x={9.2} y={20.2} width={3.6} height={1.6} rx={0.8} fill={C.dark} />
      <circle cx={18} cy={17} r={5} fill="#2F81F7" />
      <path d="M15.9 19.4 18 14.4l2.1 5M16.6 17.9h2.8" fill="none" stroke="#FFFFFF" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  /** Släckt lampa: grå glödlampa utan sken, med snedstreck. */
  bulbOff: (
    <>
      <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V17h5.2v-1.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z" fill={C.grey} opacity={0.55} />
      <rect x={9.4} y={17.6} width={5.2} height={2} rx={0.8} fill={C.grey} />
      <rect x={10.2} y={20.2} width={3.6} height={1.6} rx={0.8} fill={C.dark} />
      <path d="M4 3.5 20 19.5" stroke="#F85149" strokeWidth={2.2} strokeLinecap="round" />
    </>
  ),
  money: (
    <>
      <circle cx={12} cy={12} r={9.5} fill={C.sun} />
      <circle cx={12} cy={12} r={7} fill="none" stroke={C.ray} strokeWidth={1.4} />
      <text x={12} y={15.2} textAnchor="middle" fontSize={8} fontWeight={800} fill="#8A5A00" fontFamily="system-ui, sans-serif">kr</text>
    </>
  ),
  shield: (
    <>
      <path d="M12 2.5 4.5 5.5v6c0 5 3.3 8.3 7.5 10 4.2-1.7 7.5-5 7.5-10v-6z" fill={C.green} />
      <path d="m8.5 12 2.4 2.4 4.6-4.8" fill="none" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  shieldAlert: (
    <>
      <path d="M12 2.5 4.5 5.5v6c0 5 3.3 8.3 7.5 10 4.2-1.7 7.5-5 7.5-10v-6z" fill={C.orange} />
      <rect className="wx-flash" x={10.9} y={7} width={2.2} height={7} rx={1.1} fill="#FFFFFF" />
      <circle cx={12} cy={16.6} r={1.3} fill="#FFFFFF" />
    </>
  ),
  motion: (
    <>
      <circle cx={8} cy={4.5} r={2.2} fill={C.violet} />
      <path d="M8 7.5 5.5 13l2.5 1.5L7 21M8 7.5l2.5 5.5L13 14M7.6 10 4 11.5M9 15.5l2.5 5.5" fill="none" stroke={C.violet} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      <path className="wx-twinkle" d="M15.5 8.5a5 5 0 0 1 0 7" fill="none" stroke={C.teal} strokeWidth={2} strokeLinecap="round" />
      <path className="wx-twinkle" style={{ animationDelay: '0.6s' }} d="M18.5 6a9 9 0 0 1 0 12" fill="none" stroke={C.teal} strokeWidth={2} strokeLinecap="round" />
    </>
  ),
  battery: (
    <>
      <rect x={2} y={7} width={17} height={10} rx={2.5} fill={C.cloud} />
      <rect x={19.5} y={10} width={2.5} height={4} rx={1} fill={C.grey} />
      <rect className="wx-flash" x={3.8} y={8.8} width={4.5} height={6.4} rx={1.2} fill={C.red} />
    </>
  ),
  wifi: (
    <>
      <path className="wx-twinkle" d="M2.5 9.5a14 14 0 0 1 19 0" fill="none" stroke={C.blue} strokeWidth={2.4} strokeLinecap="round" style={{ animationDelay: '1s' }} />
      <path className="wx-twinkle" d="M5.8 13a9 9 0 0 1 12.4 0" fill="none" stroke={C.blue} strokeWidth={2.4} strokeLinecap="round" style={{ animationDelay: '0.5s' }} />
      <path className="wx-twinkle" d="M9 16.5a4.5 4.5 0 0 1 6 0" fill="none" stroke={C.blue} strokeWidth={2.4} strokeLinecap="round" />
      <circle cx={12} cy={19.5} r={1.6} fill={C.blue} />
    </>
  ),
  sun: (
    <>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => (
        <g key={a} transform={`rotate(${a} 12 12)`}>
          <rect className={`wx-beam${i % 2 ? ' wx-beam-alt' : ''}`} style={{ transformOrigin: '12px 12px' }} x={11} y={1.5} width={2} height={3.5} rx={1} fill={C.ray} />
        </g>
      ))}
      <circle cx={12} cy={12} r={5} fill={C.sun} />
    </>
  ),
  moon: (
    <>
      <path className="wx-glow" style={{ '--g': '2px' } as React.CSSProperties} d="M14 3a9 9 0 1 0 7 13.5A7.2 7.2 0 0 1 14 3z" fill={C.moon} />
      <circle className="wx-twinkle" cx={19.5} cy={5} r={1.1} fill={C.moon} />
    </>
  ),
  music: (
    <>
      <path d="M9 17V6l10-2v11" fill="none" stroke={C.violet} strokeWidth={2.2} strokeLinejoin="round" />
      <ellipse className="wx-bob" cx={6.8} cy={17.5} rx={2.6} ry={2.1} fill={C.violet} />
      <ellipse className="wx-bob" style={{ animationDelay: '0.5s' }} cx={16.8} cy={15.5} rx={2.6} ry={2.1} fill={C.teal} />
    </>
  ),
  tv: (
    <>
      <rect x={2.5} y={4} width={19} height={12.5} rx={2} fill={C.dark} />
      <rect x={4} y={5.5} width={16} height={9.5} rx={1} fill={C.blue} />
      <path className="wx-twinkle" d="M10.5 7.8v5l4-2.5z" fill={C.cloud} />
      <path d="M8 20h8M12 16.5V20" fill="none" stroke={C.grey} strokeWidth={2} strokeLinecap="round" />
    </>
  ),
  power: (
    <>
      <path d="M7 6.5a7.5 7.5 0 1 0 10 0" fill="none" stroke={C.red} strokeWidth={2.6} strokeLinecap="round" />
      <rect x={10.8} y={2.5} width={2.4} height={9} rx={1.2} fill={C.red} />
    </>
  ),
  sofa: (
    <g className="wx-bob" style={{ animationDuration: '5s' }}>
      <rect x={4} y={6} width={16} height={7} rx={2.5} fill="#A78BFA" />
      <rect x={2} y={10} width={4} height={8} rx={2} fill={C.violet} />
      <rect x={18} y={10} width={4} height={8} rx={2} fill={C.violet} />
      <rect x={5} y={12} width={14} height={5} rx={1.5} fill={C.violet} />
      <rect x={4} y={18} width={2} height={2.5} rx={0.6} fill={C.dark} />
      <rect x={18} y={18} width={2} height={2.5} rx={0.6} fill={C.dark} />
    </g>
  ),
  bed: (
    <>
      <rect x={2.5} y={5} width={2.5} height={15} rx={1.2} fill={C.wood} />
      <rect x={4} y={13} width={17.5} height={4.5} rx={1.5} fill={C.cloud} />
      <rect x={5.5} y={9.5} width={5} height={3.5} rx={1.5} fill={C.blue} />
      <rect x={11.5} y={10.5} width={10} height={3.5} rx={1.5} fill={C.violet} />
      <rect x={20} y={17} width={2} height={3} rx={0.8} fill={C.wood} />
      <text className="wx-rise" x={7} y={7} fontSize={5.5} fontWeight={800} fill={C.cloud} fontFamily="system-ui, sans-serif">z</text>
      <text className="wx-rise" style={{ animationDelay: '1.3s' }} x={10} y={5} fontSize={4.5} fontWeight={800} fill={C.cloud} fontFamily="system-ui, sans-serif">z</text>
    </>
  ),
  door: (
    <>
      <rect x={5} y={2.5} width={14} height={19} rx={1.5} fill={C.grey} />
      <rect x={6.8} y={4} width={10.4} height={17.5} rx={1} fill={C.wood} />
      <circle className="wx-twinkle" cx={14.8} cy={12.5} r={1.1} fill={C.sun} />
    </>
  ),
  window: (
    <>
      <rect x={3} y={3} width={18} height={18} rx={2} fill={C.cloud} />
      <rect x={5} y={5} width={6} height={6} rx={0.8} fill={C.blue} />
      <rect x={13} y={5} width={6} height={6} rx={0.8} fill={C.blue} />
      <rect x={5} y={13} width={6} height={6} rx={0.8} fill={C.blue} />
      <rect x={13} y={13} width={6} height={6} rx={0.8} fill={C.blue} />
      <path className="wx-twinkle" d="M6 9.5l3-3M14 9.5l3-3M6 17.5l3-3M14 17.5l3-3" stroke="#FFFFFF" strokeWidth={1.2} strokeLinecap="round" />
    </>
  ),
  // Öppet fönster vid varning: högra fönsterhalvan fladdrar på gångjärnet, vindstreck blåser in.
  windowOpen: (
    <>
      <rect x={3} y={3} width={18} height={18} rx={2} fill={C.dark} />
      <rect x={5} y={5} width={6} height={6} rx={0.8} fill={C.blue} />
      <rect x={5} y={13} width={6} height={6} rx={0.8} fill={C.blue} />
      <g className="win-flap">
        <rect x={12.5} y={3.5} width={8} height={17} rx={1.2} fill={C.cloud} />
        <rect x={14} y={5} width={5} height={6} rx={0.8} fill={C.blue} />
        <rect x={14} y={13} width={5} height={6} rx={0.8} fill={C.blue} />
      </g>
      <path className="wx-blink" d="M-1 8h4M-2 12h5M-1 16h4" stroke={C.grey} strokeWidth={1.4} strokeLinecap="round" />
    </>
  ),
  wc: (
    <>
      <rect x={6} y={2.5} width={12} height={6.5} rx={1.5} fill={C.grey} />
      <path d="M4.5 10h15a7.5 7.5 0 0 1-15 0z" fill={C.cloud} />
      <path d="M9 16.5 8 21.5h8l-1-5" fill={C.cloud} />
      <rect x={4.5} y={9} width={15} height={2} rx={1} fill={C.blue} />
      <path className="wx-fall" d="M12 11.6c-.9 1.3-1.2 1.9-1.2 2.4a1.2 1.2 0 0 0 2.4 0c0-.5-.3-1.1-1.2-2.4z" fill={C.blue} />
    </>
  ),
  pot: (
    <>
      <path className="wx-fall" style={{ animationDirection: 'reverse' }} d="M9 6.5c0-1.5 1.5-1.5 1.5-3M13.5 6.5c0-1.5 1.5-1.5 1.5-3" fill="none" stroke={C.grey} strokeWidth={1.6} strokeLinecap="round" />
      <rect x={3.5} y={9} width={17} height={2.5} rx={1.2} fill="#C2402F" />
      <path d="M5 11.5h14v5.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" fill={C.red} />
      <rect x={1.5} y={12} width={3} height={2} rx={1} fill={C.dark} />
      <rect x={19.5} y={12} width={3} height={2} rx={1} fill={C.dark} />
    </>
  ),
  box: (
    <g className="wx-bob">
      <path d="M3 7.5 12 3l9 4.5v10L12 22l-9-4.5z" fill={C.wood} />
      <path d="M3 7.5 12 12l9-4.5L12 3z" fill="#E0A877" />
      <path d="M12 12v10" stroke="#9C6A42" strokeWidth={1.4} />
      <path d="m7.5 5.3 9 4.5" stroke={C.cloud} strokeWidth={1.8} />
    </g>
  ),
} as const;

// Linjeikoner för rena kontroller (följer textfärgen).
const LINE = {
  plane: 'M21 15.5v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V8.5l-8 5v2l8-2.5V18l-2 1.5V21l3.5-1 3.5 1v-1.5L13 18v-5z',
  camera: 'M4 8h3l1.5-2h7L17 8h3v11H4zM12 10.5a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 1 0 0-6.5',
  wind: 'M3 8.5h10.5a2.75 2.75 0 1 0-2.75-2.75M3 12.5h15a3 3 0 1 1-3 3M3 16.5h7',
  volDown: 'M3 9.5v5h3.5L11 18V6L6.5 9.5zM15 12h5',
  volUp: 'M3 9.5v5h3.5L11 18V6L6.5 9.5zM15 12h6M18 9v6',
  mute: 'M3 9.5v5h3.5L11 18V6L6.5 9.5zM15 9.5l5 5M20 9.5l-5 5',
  playPause: 'M4 6v12l7.5-6zM15 6v12M20 6v12',
  powerLine: 'M12 3v8M6.8 6.6a7.5 7.5 0 1 0 10.4 0',
  logo: 'M3 11 12 4l9 7M5 10v10h14V10M10 20v-5h4v5',
  back: 'm15 6-6 6 6 6',
  refresh: 'M20 11a8 8 0 0 0-14.9-3.5M4 4v4h4M4 13a8 8 0 0 0 14.9 3.5M20 20v-4h-4',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  gear: 'M10.3 2h3.4l.5 2.6 1.9.8 2.2-1.5 2.4 2.4-1.5 2.2.8 1.9 2.6.5v3.4l-2.6.5-.8 1.9 1.5 2.2-2.4 2.4-2.2-1.5-1.9.8-.5 2.6h-3.4l-.5-2.6-1.9-.8-2.2 1.5-2.4-2.4 1.5-2.2-.8-1.9L2 13.7v-3.4l2.6-.5.8-1.9-1.5-2.2 2.4-2.4 2.2 1.5 1.9-.8zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7',
  robot: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M5.5 9.5h13M12 13a2 2 0 1 0 0 4 2 2 0 1 0 0-4M9 6.5h6',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  shrink: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  cloud: 'M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6 11a3.5 3.5 0 0 0 1 7z',
  cloudSun: 'M12 2v2M4.9 4.9l1.4 1.4M2 12h2M17.7 6.3l1.4-1.4M8 12a4 4 0 0 1 7.5-2M9 20h8a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 14.5 3 3 0 0 0 9 20z',
  rain: 'M7 14h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6 7a3.5 3.5 0 0 0 1 7zM8 17l-1 3M12 17l-1 3M16 17l-1 3',
  snow: 'M7 14h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6 7a3.5 3.5 0 0 0 1 7zM8 18h.01M12 20h.01M16 18h.01M10 22h.01M14 22h.01',
  fog: 'M4 10h16M4 14h16M6 18h12M7 6h10',
  thunder: 'M7 14h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6 7a3.5 3.5 0 0 0 1 7zM13 15l-3 4h4l-3 4',
} as const;

export type IconName = keyof typeof FLAT | keyof typeof LINE;

export function Icon({ name, size = 24, className }: { name: IconName; size?: number; className?: string }) {
  if (name in FLAT) {
    return (
      <svg viewBox="0 0 24 24" width={`${size / 16}rem`} height={`${size / 16}rem`} aria-hidden="true" className={`shrink-0 overflow-visible ${className ?? ''}`}>
        {FLAT[name as keyof typeof FLAT]}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width={`${size / 16}rem`} height={`${size / 16}rem`} aria-hidden="true" className={`ico ${className ?? ''}`}>
      <path d={LINE[name as keyof typeof LINE]} />
    </svg>
  );
}
