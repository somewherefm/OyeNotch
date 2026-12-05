import { type SVGProps, useId } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

const base = ({ size = 16, ...rest }: P) => ({
	width: size,
	height: size,
	viewBox: "0 0 24 24",
	fill: "currentColor",
	...rest,
});

/** The OyeNotch app icon (same artwork as `src-tauri/app-icon.svg`). */
export function AppLogo({ size = 16, ...rest }: P) {
	const id = useId();
	const bg = `${id}-bg`;
	const oyen = `${id}-oyen`;
	const ear = `${id}-ear`;
	const paw = `${id}-paw`;
	const rim = `${id}-rim`;
	const clip = `${id}-clip`;

	return (
		<svg width={size} height={size} viewBox="64 64 896 896" aria-hidden {...rest}>
			<defs>
				<linearGradient id={bg} x1="0" y1="0" x2="1" y2="1">
					<stop offset="0%" stopColor="#2a2640" />
					<stop offset="100%" stopColor="#14121f" />
				</linearGradient>
				<linearGradient id={oyen} x1="0.3" y1="0" x2="0.7" y2="1">
					<stop offset="0%" stopColor="#ffae54" />
					<stop offset="100%" stopColor="#e87324" />
				</linearGradient>
				<linearGradient id={ear} x1="0.5" y1="0" x2="0.5" y2="1">
					<stop offset="0%" stopColor="#ffd9bd" />
					<stop offset="100%" stopColor="#f7a882" />
				</linearGradient>
				<linearGradient id={paw} x1="0.5" y1="0" x2="0.5" y2="1">
					<stop offset="0%" stopColor="#ffd08e" />
					<stop offset="100%" stopColor="#f59a47" />
				</linearGradient>
				<linearGradient id={rim} x1="0" y1="0" x2="1" y2="1">
					<stop offset="0%" stopColor="#c4a7e7" stopOpacity="0.58" />
					<stop offset="50%" stopColor="#ebbcba" stopOpacity="0.38" />
					<stop offset="100%" stopColor="#f6c177" stopOpacity="0.58" />
				</linearGradient>
				<clipPath id={clip}>
					<rect x="64" y="64" width="896" height="896" rx="220" />
				</clipPath>
			</defs>
			<rect x="64" y="64" width="896" height="896" rx="220" fill={`url(#${bg})`} />
			<g clipPath={`url(#${clip})`}>
				<ellipse cx="470" cy="910" rx="380" ry="230" fill="#f6c177" opacity="0.11" />
				<g fill="none" stroke="#ffdfb8" strokeWidth="11" strokeLinecap="round" opacity="0.82">
					<path d="M 228 770 Q 166 756 116 762" />
					<path d="M 218 812 Q 158 812 108 828" />
					<path d="M 224 852 Q 170 864 128 886" />
					<path d="M 712 770 Q 770 756 818 762" />
					<path d="M 720 812 Q 778 812 824 826" />
					<path d="M 714 852 Q 764 864 804 884" />
				</g>
				<path
					d="M 730 960 C 806 888, 838 754, 796 614 C 764 504, 774 404, 824 342"
					fill="none"
					stroke={`url(#${oyen})`}
					strokeWidth="74"
					strokeLinecap="round"
				/>
				<path
					d="M 192 960 C 192 806, 220 714, 266 654 C 246 574, 240 494, 250 442 C 256 410, 286 404, 314 426 C 356 460, 392 504, 412 544 C 450 532, 496 532, 536 544 C 562 506, 606 468, 654 440 C 684 422, 712 436, 706 468 C 696 520, 682 590, 668 656 C 716 716, 748 808, 748 960 Z"
					fill={`url(#${oyen})`}
				/>
				<path
					d="M 284 484 C 276 528, 282 578, 298 614 C 324 584, 352 562, 378 552 C 352 518, 316 490, 284 484 Z"
					fill={`url(#${ear})`}
					opacity="0.88"
				/>
				<path
					d="M 664 494 C 668 538, 658 584, 638 618 C 614 588, 588 566, 564 556 C 594 524, 630 500, 664 494 Z"
					fill={`url(#${ear})`}
					opacity="0.88"
				/>
				<rect x="462" y="566" width="22" height="54" rx="11" fill="#c75812" opacity="0.50" />
				<rect
					x="422"
					y="578"
					width="18"
					height="40"
					rx="9"
					transform="rotate(-14 431 598)"
					fill="#c75812"
					opacity="0.42"
				/>
				<rect
					x="506"
					y="578"
					width="18"
					height="40"
					rx="9"
					transform="rotate(14 515 598)"
					fill="#c75812"
					opacity="0.42"
				/>
				<circle cx="384" cy="756" r="82" fill="#fffaf2" />
				<circle cx="562" cy="756" r="82" fill="#fffaf2" />
				<circle cx="370" cy="742" r="50" fill="#191724" />
				<circle cx="548" cy="742" r="50" fill="#191724" />
				<circle cx="350" cy="722" r="19" fill="#ffffff" />
				<circle cx="388" cy="762" r="8" fill="#ffffff" opacity="0.85" />
				<circle cx="528" cy="722" r="19" fill="#ffffff" />
				<circle cx="566" cy="762" r="8" fill="#ffffff" opacity="0.85" />
				<ellipse cx="302" cy="832" rx="28" ry="15" fill="#eb6f92" opacity="0.28" />
				<ellipse cx="644" cy="832" rx="28" ry="15" fill="#eb6f92" opacity="0.28" />
				<path d="M 448 846 Q 473 833 498 846 Q 486 875 473 875 Q 460 875 448 846 Z" fill="#eb6f92" />
				<path
					d="M 462 848 Q 473 842 484 848"
					fill="none"
					stroke="#ffdce6"
					strokeWidth="4.5"
					strokeLinecap="round"
					opacity="0.7"
				/>
				<g>
					<circle cx="204" cy="944" r="34" fill={`url(#${paw})`} />
					<circle cx="250" cy="932" r="38" fill={`url(#${paw})`} />
					<circle cx="296" cy="944" r="34" fill={`url(#${paw})`} />
					<rect x="190" y="936" width="120" height="36" rx="16" fill={`url(#${paw})`} />
					<path
						d="M 224 934 L 222 962 M 274 934 L 276 962"
						stroke="#d96e22"
						strokeWidth="7"
						strokeLinecap="round"
						opacity="0.65"
					/>
				</g>
				<g>
					<circle cx="644" cy="944" r="34" fill={`url(#${paw})`} />
					<circle cx="690" cy="932" r="38" fill={`url(#${paw})`} />
					<circle cx="736" cy="944" r="34" fill={`url(#${paw})`} />
					<rect x="630" y="936" width="120" height="36" rx="16" fill={`url(#${paw})`} />
					<path
						d="M 664 934 L 662 962 M 714 934 L 716 962"
						stroke="#d96e22"
						strokeWidth="7"
						strokeLinecap="round"
						opacity="0.65"
					/>
				</g>
			</g>
			<rect x="70" y="70" width="884" height="884" rx="214" fill="none" stroke={`url(#${rim})`} strokeWidth="12" />
		</svg>
	);
}

export const GitHubIcon = (p: P) => (
	<svg aria-hidden {...base(p)}>
		<path d="M12 1.5a10.5 10.5 0 0 0-3.32 20.46c.53.1.72-.23.72-.5v-1.84c-2.92.63-3.54-1.4-3.54-1.4-.48-1.22-1.17-1.54-1.17-1.54-.95-.65.08-.64.08-.64 1.05.08 1.6 1.08 1.6 1.08.94 1.6 2.46 1.14 3.06.87.1-.68.37-1.14.66-1.4-2.33-.27-4.78-1.17-4.78-5.18 0-1.14.4-2.08 1.08-2.81-.11-.27-.47-1.34.1-2.78 0 0 .88-.28 2.89 1.07a10 10 0 0 1 5.26 0c2-1.35 2.88-1.07 2.88-1.07.58 1.44.22 2.51.11 2.78.67.73 1.08 1.67 1.08 2.8 0 4.03-2.46 4.91-4.8 5.17.38.33.71.97.71 1.96v2.9c0 .28.19.61.73.5A10.5 10.5 0 0 0 12 1.5Z" />
	</svg>
);
