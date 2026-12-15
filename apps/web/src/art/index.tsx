import { useId } from 'react'
import type { Art, Hero } from '@iskra/contracts'

function Fox() {
  return (
    <g>
      <path fill="#c85a28" d="M312 410Q394 393 395 284Q509 400 384 446Q333 452 312 410" />
      <path
        fill="#fff1cd"
        d="M395 284Q454 343 431 392L424 369L411 383L406 362L389 370Q399 311 395 284"
      />
      <path fill="#e87536" d="M267 324Q201 410 242 437L349 436Q387 410 326 327" />
      <path fill="#fff0d6" d="M283 351Q262 373 278 421H319Q337 374 308 350" />
      <path
        fill="#66372a"
        d="M245 397Q221 433 257 438H278L272 398ZM326 398L321 438H346Q377 432 350 395Z"
      />
      <path fill="#0c6358" d="M327 342Q370 368 397 354L400 388Q359 397 324 363" />
      <path fill="#249987" d="M240 327Q308 353 354 321L351 352Q293 380 242 356Z" />
      <path
        fill="#f58940"
        d="M205 275Q177 220 193 149Q237 159 272 203Q300 196 326 203Q365 154 406 147Q422 207 394 272L413 295Q379 345 299 347Q218 346 186 293Z"
      />
      <path
        fill="#84372c"
        d="M213 241Q196 194 206 174Q235 187 248 212ZM354 211Q375 183 395 172Q401 208 384 241Z"
      />
      <path fill="#ffb28a" d="M220 229L211 190L239 216ZM366 213L391 187L381 230Z" />
      <path
        fill="#fff4d8"
        d="M185 290Q230 259 263 288L300 308L336 287Q370 262 414 291Q368 353 300 346Q226 349 185 290"
      />
      <g fill="#372f27">
        <ellipse cx="249" cy="266" rx="8" ry="12" />
        <ellipse cx="351" cy="266" rx="8" ry="12" />
        <path d="M286 296Q300 287 314 296Q300 318 286 296" />
      </g>
      <g fill="white">
        <circle cx="251" cy="262" r="3" />
        <circle cx="353" cy="262" r="3" />
      </g>
      <path
        d="M288 311Q300 323 312 311"
        fill="none"
        stroke="#573222"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <g fill="#ffb08b">
        <ellipse cx="229" cy="295" rx="14" ry="6" />
        <ellipse cx="370" cy="295" rx="14" ry="6" />
      </g>
    </g>
  )
}
export function Friend({ hero }: { hero: Hero }) {
  if (hero === 'fox') return <Fox />
  const robot = hero === 'robot',
    owl = hero === 'owl'
  const coat = robot ? '#8fcadc' : owl ? '#af7a51' : '#746495'
  return (
    <g fill={coat}>
      <rect x="229" y="304" width="142" height="132" rx="56" />
      {robot ? (
        <path d="M300 226V160" stroke="#334953" strokeWidth="11" />
      ) : (
        <path d="M200 274L212 159L289 219H312L395 159L402 280" />
      )}
      {robot && <circle cx="300" cy="158" r="18" fill="#f38343" />}
      <rect x="192" y="202" width="216" height="151" rx={robot ? 37 : 80} />
      <rect x="211" y="230" width="178" height="95" rx="47" fill={robot ? '#204147' : '#ffebc5'} />
      {[254, 346].map((x) => (
        <circle key={x} cx={x} cy="272" r={owl ? 26 : 13} fill={robot ? '#90fff6' : '#342927'} />
      ))}
      <path d="M284 293L300 309L316 293Z" fill="#ff8546" />
      <path d="M260 361H340" stroke="#ffe0a6" strokeWidth="17" strokeLinecap="round" />
    </g>
  )
}
export function Illustration({ art, hero, heroName }: { art: Art; hero: Hero; heroName?: string }) {
  const id = useId()
  const customHero =
    hero === 'cat' && heroName && !/^(кот|кошка|кот[её]нок)$/iu.test(heroName.trim())
  const colors = {
    forest: ['#6ec0ad', '#fff5b4', '#75a979', '#327b65', '#184f46'],
    space: ['#273265', '#9584b9', '#615288', '#403d75', '#272345'],
    ocean: ['#5fb9dc', '#ccf8ea', '#33a7b6', '#197b90', '#10475d'],
    sky: ['#8cbaee', '#fff1d2', '#9d93cf', '#676099', '#40426a'],
    book: ['#edb380', '#fdf1af', '#bd8754', '#876247', '#583f35'],
  }[art]
  return (
    <svg
      aria-hidden="true"
      className="scene"
      viewBox="0 0 600 540"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={colors[0]} />
          <stop offset=".62" stopColor={colors[1]} />
        </linearGradient>
        <path
          id={`${id}p`}
          d="M0 -265L-39 -175L-21 -180L-61 -104L-34 -111L-76 -28L-7 -40V40H7V-40L75 -28L38 -110L59 -104L24 -180L39 -175Z"
        />
        <path id={`${id}s`} d="M0 -16Q2 -2 12 0Q2 2 0 16Q-2 2 -12 0Q-2 -2 0 -16" />
      </defs>
      <rect width="600" height="540" fill={`url(#${id})`} />
      <circle cx="323" cy="190" r="135" fill="#fff9cd" opacity=".27" />
      <circle cx="323" cy="190" r="105" fill="#fff9cd" />
      {art === 'space' && (
        <ellipse
          cx="325"
          cy="180"
          rx="180"
          ry="21"
          fill="none"
          stroke="#fddfa4"
          strokeWidth="7"
          transform="rotate(-16 325 180)"
        />
      )}
      <path fill={colors[2]} d="M0 204Q118 161 273 301Q411 185 600 215V540H0" opacity=".7" />
      <path fill={colors[3]} d="M0 231Q322 426 600 225V540H0" />
      {art === 'forest' &&
        [
          [31, 344, 1.48],
          [101, 364, 1.28],
          [160, 374, 0.82],
          [447, 337, 0.65],
          [511, 365, 1.22],
          [570, 295, 1.6],
          [188, 363, 0.51],
          [76, 427, 1.06],
          [553, 429, 1.37],
        ].map(([x, y, s], i) => (
          <use
            key={x}
            href={`#${id}p`}
            transform={`translate(${x} ${y}) scale(${s})`}
            fill={colors[i < 7 ? 3 : 4]}
            opacity={i < 7 ? 0.76 : 1}
          />
        ))}
      <path fill={colors[4]} d="M0 317Q106 402 300 393Q509 367 600 303V540H0" />
      <ellipse cx="300" cy="522" rx="285" ry="115" fill={colors[2]} />
      <ellipse cx="300" cy="434" rx="127" ry="16" fill={colors[4]} opacity=".4" />
      {customHero ? (
        <g data-art="custom-hero">
          <circle cx="300" cy="320" r="100" fill="#204147" stroke="#fff4d8" strokeWidth="8" />
          <circle cx="300" cy="320" r="78" fill="none" stroke="#9cd7c0" strokeWidth="3" />
          <path d="M343 269L320 340L257 371L280 299Z" fill="#ffcf66" />
          <path d="M343 269L320 340L280 299Z" fill="#ffefbb" />
          <circle cx="300" cy="320" r="8" fill="#204147" />
        </g>
      ) : (
        <Friend hero={hero} />
      )}
      {[
        [154, 145, 1],
        [438, 113, 0.65],
        [469, 236, 1.1],
        [155, 321, 0.54],
        [260, 122, 0.5],
        [358, 56, 0.56],
        [408, 434, 0.75],
        [118, 249, 0.4],
        [204, 419, 0.55],
      ].map(([x, y, s]) => (
        <use
          key={x}
          href={`#${id}s`}
          transform={`translate(${x} ${y}) scale(${s})`}
          fill="#fff9b8"
        />
      ))}
      {[0, 1].map((n) => (
        <g key={n} transform={n ? 'translate(600 0) scale(-1 1)' : ''}>
          <path d="M0 368Q113 392 111 478Q177 424 199 504Q263 477 299 540H0" fill={colors[4]} />
          <path
            d="M53 479Q24 435 43 388Q84 436 73 465Q79 421 116 413Q110 469 53 479M116 529Q98 483 118 456Q141 483 134 508Q159 460 185 472Q171 526 116 529"
            fill={colors[3]}
          />
          <g fill="#ffd797">
            <circle cx="139" cy="445" r="6" />
            <circle cx="163" cy="430" r="4" />
            <circle cx="178" cy="449" r="6" />
          </g>
        </g>
      ))}
    </svg>
  )
}

/** Локальное изображение пера (разрешённый список id из формата v2). */
export function SearchItemArt({ id }: { id: string }) {
  if (id !== 'feather') return null
  return (
    <svg aria-hidden="true" className="search-art" viewBox="0 0 48 48">
      <path
        d="M34 6Q20 10 14 22Q10 30 10 38L14 34Q16 26 22 18Q28 12 34 6Z"
        fill="#f4e7c3"
        stroke="#8a6d3b"
        strokeWidth="2"
      />
      <path d="M14 34Q22 28 30 14" fill="none" stroke="#8a6d3b" strokeWidth="2" />
      <path d="M10 38L6 44" stroke="#8a6d3b" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

/** Неинтерактивный фон поисковой сцены: листья и ветки под целями. */
export function SearchSceneBackdrop() {
  return (
    <svg aria-hidden="true" className="search-backdrop" viewBox="0 0 600 540" preserveAspectRatio="xMidYMid slice">
      <g stroke="#5d7a52" strokeWidth="6" fill="none" strokeLinecap="round">
        <path d="M40 120Q120 100 180 140" />
        <path d="M300 300Q380 280 440 320" />
        <path d="M430 140Q500 120 560 160" />
      </g>
      <g fill="#7fa66b">
        <ellipse cx="120" cy="150" rx="26" ry="14" transform="rotate(-20 120 150)" />
        <ellipse cx="200" cy="120" rx="22" ry="12" transform="rotate(15 200 120)" />
        <ellipse cx="330" cy="320" rx="28" ry="15" transform="rotate(-10 330 320)" />
        <ellipse cx="420" cy="340" rx="24" ry="13" transform="rotate(25 420 340)" />
        <ellipse cx="500" cy="160" rx="26" ry="14" transform="rotate(-15 500 160)" />
        <ellipse cx="560" cy="180" rx="20" ry="11" transform="rotate(20 560 180)" />
      </g>
      <g fill="#9dbb85">
        <ellipse cx="160" cy="170" rx="18" ry="10" transform="rotate(30 160 170)" />
        <ellipse cx="370" cy="300" rx="20" ry="11" transform="rotate(-25 370 300)" />
        <ellipse cx="530" cy="140" rx="16" ry="9" transform="rotate(10 530 140)" />
      </g>
    </svg>
  )
}

/** Локальная иллюстрация детали мостика (разрешённый список id формата v2). */
export function AssemblyPieceArt({ id }: { id: string }) {
  if (id === 'plank')
    return (
      <svg aria-hidden="true" className="build-art" viewBox="0 0 48 48">
        <rect x="6" y="18" width="36" height="12" rx="3" fill="#c89a5b" stroke="#7a5527" strokeWidth="2" />
        <path d="M12 21v6M20 21v6M28 21v6M36 21v6" stroke="#a97c42" strokeWidth="2" />
      </svg>
    )
  if (id === 'log')
    return (
      <svg aria-hidden="true" className="build-art" viewBox="0 0 48 48">
        <rect x="4" y="20" width="40" height="10" rx="5" fill="#8a6238" stroke="#5d4020" strokeWidth="2" />
        <ellipse cx="44" cy="25" rx="3" ry="5" fill="#d9b27a" stroke="#5d4020" strokeWidth="1.5" />
        <circle cx="44" cy="25" r="1.5" fill="#8a6238" />
      </svg>
    )
  if (id === 'peg')
    return (
      <svg aria-hidden="true" className="build-art" viewBox="0 0 48 48">
        <path d="M22 6h4l2 24h-8z" fill="#b98a52" stroke="#6d4a22" strokeWidth="2" />
        <path d="M16 30h16l-2 12H18z" fill="#8a6238" stroke="#6d4a22" strokeWidth="2" />
      </svg>
    )
  return null
}

/** Неинтерактивный фон сборочной сцены: ручей, берега и контур мостика. */
export function BridgeBackdrop() {
  return (
    <svg aria-hidden="true" className="build-backdrop" viewBox="0 0 600 540" preserveAspectRatio="xMidYMid slice">
      <path d="M0 330Q150 300 300 330T600 330V540H0Z" fill="#a9d6dc" />
      <path d="M0 330Q150 300 300 330T600 330" fill="none" stroke="#6aa9b5" strokeWidth="6" />
      <path d="M0 470Q150 440 300 470T600 470" fill="none" stroke="#7fc0c9" strokeWidth="5" />
      <g stroke="#7a5527" strokeWidth="5" fill="none" opacity=".45">
        <path d="M170 380Q300 330 430 380" />
        <path d="M200 380v-40M300 352v-40M400 380v-40" />
      </g>
      <g fill="#7fa66b">
        <ellipse cx="60" cy="420" rx="40" ry="18" />
        <ellipse cx="540" cy="430" rx="44" ry="20" />
      </g>
      <g fill="#9dbb85">
        <ellipse cx="30" cy="460" rx="36" ry="16" />
        <ellipse cx="570" cy="470" rx="38" ry="17" />
      </g>
    </svg>
  )
}
