export function Backdrop({ file }: { file: string }) {
  const water = file === "juanico",
    farm = file === "highland";
  return (
    <g className="horizon">
      <circle cx="252" cy="65" r="36" fill={farm ? "#ffc85a" : "#ffdf91"} />
      <path
        fill={water ? "#2c8695" : farm ? "#a4655e" : "#307f76"}
        d="M-430 135L-300 35 -176 89 -118 31 41 135 130 90 198 135 330 60 630 110V200H-430Z"
      />
      <path
        fill={farm ? "#663960" : "#144055"}
        d="M-430 153L-223 76 -114 125 -41 104 92 158 167 123 244 153 384 83 588 139V200H-430Z"
      />
      {water ? (
        <>
          <path fill="#0e607a" d="M-410 157H600V200H-410Z" />
          <path
            fill="none"
            stroke="#30c6af"
            strokeWidth="6"
            d="M-420 145H590M-178 180V145L-136 96 -96 145 -56 96 -16 145V180M-96 180V145M245 180V145L285 96 325 145 365 96 405 145V180M325 180V145"
          />
        </>
      ) : farm ? (
        <path
          fill="#bf9153"
          d="M-370 166L-65 130 108 190 390 133 600 200H-370Z"
        />
      ) : (
        <path
          fill="#135244"
          d="M-370 200L-196 127 -128 153 -93 121 25 190 150 176 298 123 360 158 480 118V200Z"
        />
      )}
      <path
        fill="#061931"
        opacity=".72"
        d="M-510 136L-180 161 40 208 323 149 610 179V215H-510Z"
      />
    </g>
  );
}
