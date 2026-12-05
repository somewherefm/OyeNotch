import { useReducedMotion } from "motion/react";
import type { WeatherSceneKind } from "../types";

const RAIN_DROPS = [
	{ left: "6%", delay: "0s", dur: "1.1s", h: 18 },
	{ left: "14%", delay: "0.4s", dur: "0.95s", h: 22 },
	{ left: "23%", delay: "0.15s", dur: "1.2s", h: 16 },
	{ left: "32%", delay: "0.65s", dur: "1.05s", h: 20 },
	{ left: "41%", delay: "0.25s", dur: "0.9s", h: 24 },
	{ left: "52%", delay: "0.55s", dur: "1.15s", h: 18 },
	{ left: "61%", delay: "0.1s", dur: "1.0s", h: 21 },
	{ left: "71%", delay: "0.75s", dur: "1.25s", h: 17 },
	{ left: "80%", delay: "0.35s", dur: "0.98s", h: 22 },
	{ left: "89%", delay: "0.5s", dur: "1.08s", h: 19 },
	{ left: "95%", delay: "0.2s", dur: "1.12s", h: 15 },
];

const SNOW_FLAKES = [
	{ left: "8%", delay: "0s", dur: "4.6s", size: 4 },
	{ left: "19%", delay: "1.2s", dur: "5.2s", size: 3 },
	{ left: "30%", delay: "0.6s", dur: "4.1s", size: 5 },
	{ left: "42%", delay: "2.1s", dur: "5.5s", size: 3 },
	{ left: "55%", delay: "0.9s", dur: "4.8s", size: 4 },
	{ left: "67%", delay: "1.8s", dur: "4.3s", size: 5 },
	{ left: "78%", delay: "0.3s", dur: "5.0s", size: 3 },
	{ left: "89%", delay: "2.5s", dur: "4.5s", size: 4 },
];

const STARS = [
	{ left: "12%", top: "18%", delay: "0s", dur: "2.8s", size: 2.5 },
	{ left: "26%", top: "30%", delay: "0.9s", dur: "3.4s", size: 2 },
	{ left: "44%", top: "14%", delay: "1.5s", dur: "2.6s", size: 3 },
	{ left: "62%", top: "24%", delay: "0.4s", dur: "3.1s", size: 2 },
	{ left: "76%", top: "16%", delay: "1.9s", dur: "2.9s", size: 3 },
	{ left: "86%", top: "34%", delay: "0.7s", dur: "3.6s", size: 2 },
	{ left: "91%", top: "19%", delay: "1.2s", dur: "2.7s", size: 2.5 },
];

/**
 * Ambient Rosé Pine weather backdrop layer rendered inside the expanded weather
 * card. Automatically unmounts when the panel closes and honors `animated` +
 * `prefers-reduced-motion`.
 */
export function WeatherScene({ scene, animated }: { scene: WeatherSceneKind; animated: boolean }) {
	const reduced = useReducedMotion();
	const play = animated && !reduced;
	return (
		<div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
			{scene === "clear-day" && (
				<>
					<div
						className="absolute inset-0"
						style={{
							background:
								"radial-gradient(62% 72% at 88% 12%, rgba(246, 193, 119, 0.24) 0%, rgba(235, 188, 186, 0.08) 45%, transparent 75%)",
						}}
					/>
					<span
						className={
							play
								? "absolute -top-8 -right-8 size-36 rounded-full"
								: "absolute -top-8 -right-8 size-36 rounded-full opacity-55"
						}
						style={{
							background: "radial-gradient(circle, rgba(246, 193, 119, 0.48) 0%, rgba(246, 193, 119, 0) 70%)",
							animation: play ? "weather-sun-pulse 5.5s ease-in-out infinite" : undefined,
						}}
					/>
				</>
			)}

			{scene === "clear-night" && (
				<>
					<div
						className="absolute inset-0"
						style={{
							background:
								"radial-gradient(68% 80% at 84% 12%, rgba(196, 167, 231, 0.22) 0%, rgba(156, 207, 216, 0.06) 50%, transparent 78%)",
						}}
					/>
					{STARS.map((s) => (
						<span
							key={`${s.left}-${s.top}`}
							className={play ? "absolute rounded-full bg-accent" : "absolute rounded-full bg-accent/65"}
							style={{
								left: s.left,
								top: s.top,
								width: s.size,
								height: s.size,
								boxShadow: "0 0 6px rgba(196, 167, 231, 0.7)",
								animation: play ? `weather-twinkle ${s.dur} ease-in-out ${s.delay} infinite` : undefined,
							}}
						/>
					))}
				</>
			)}

			{(scene === "partly-cloudy" || scene === "cloudy" || scene === "fog") && (
				<>
					<div
						className="absolute inset-0"
						style={{
							background:
								scene === "partly-cloudy"
									? "radial-gradient(60% 65% at 85% 15%, rgba(246, 193, 119, 0.16) 0%, rgba(144, 140, 170, 0.1) 50%, transparent 80%)"
									: "radial-gradient(75% 80% at 50% 0%, rgba(144, 140, 170, 0.18) 0%, transparent 75%)",
						}}
					/>
					<span
						className="absolute top-3 right-8 h-10 w-36 rounded-full bg-white/6 blur-xl"
						style={{ animation: play ? "weather-cloud-drift 9s ease-in-out infinite" : undefined }}
					/>
					<span
						className="absolute top-10 left-12 h-8 w-44 rounded-full bg-[#9ccfd8]/6 blur-xl"
						style={{ animation: play ? "weather-cloud-drift 12s ease-in-out 2s infinite reverse" : undefined }}
					/>
				</>
			)}

			{(scene === "rain" || scene === "storm") && (
				<>
					<div
						className="absolute inset-0"
						style={{
							background:
								scene === "storm"
									? "radial-gradient(75% 85% at 75% 0%, rgba(196, 167, 231, 0.2) 0%, rgba(156, 207, 216, 0.08) 50%, transparent 82%)"
									: "radial-gradient(70% 80% at 80% 0%, rgba(156, 207, 216, 0.2) 0%, transparent 76%)",
						}}
					/>
					{play &&
						RAIN_DROPS.map((d) => (
							<span
								key={`${d.left}-${d.delay}`}
								className="absolute top-0 w-[1.5px] rounded-full bg-ok/65"
								style={{
									left: d.left,
									height: d.h,
									animation: `weather-rain ${d.dur} linear ${d.delay} infinite`,
								}}
							/>
						))}
					{scene === "storm" && play && (
						<div
							className="absolute inset-0"
							style={{
								background:
									"radial-gradient(circle at 72% 18%, rgba(246, 193, 119, 0.65), rgba(196, 167, 231, 0.28) 55%, transparent 80%)",
								animation: "weather-lightning 7.5s ease-in-out infinite",
							}}
						/>
					)}
				</>
			)}

			{scene === "snow" && (
				<>
					<div
						className="absolute inset-0"
						style={{
							background: "radial-gradient(70% 75% at 75% 0%, rgba(224, 222, 244, 0.16) 0%, transparent 78%)",
						}}
					/>
					{play &&
						SNOW_FLAKES.map((f) => (
							<span
								key={`${f.left}-${f.delay}`}
								className="absolute top-0 rounded-full bg-text/75 blur-[0.3px]"
								style={{
									left: f.left,
									width: f.size,
									height: f.size,
									animation: `weather-snow ${f.dur} ease-in-out ${f.delay} infinite`,
								}}
							/>
						))}
				</>
			)}
		</div>
	);
}
