import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { font, useTheme } from '../theme';
import { T } from './ui';

const H = 190, TOP = 12, BOTTOM = 26, LEFT = 44, RIGHT = 10;

/** Round gridline values covering [min, max]. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (max <= min) max = min + 1;
  const raw = (max - min) / (count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  const out: number[] = [];
  for (let v = lo; v < max + step - 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

const label = (n: number) => (Math.abs(n) >= 10_000 ? `${+(n / 1000).toFixed(1)}K` : String(+n.toFixed(2)).replace(/\B(?=(\d{3})+(?!\d))/g, ','));

type Goal = { value: number; name: string };
type Point = { label: string; value: number | null; /** Shown when selected. */ detail?: string };

/** Which few x labels to print: first, last, and an even spread that does not collide. */
function xLabels(n: number, plot: number) {
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plot / 58))));
  return (i: number) => (n - 1 - i) % every === 0;
}

function useChart() {
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  return { width, setWidth, picked, setPicked };
}

/** The readout above a chart doubles as its tooltip: tap a bar or point to read it. */
function Readout({ main, sub }: { main: string; sub: string }) {
  return (
    <View accessibilityLiveRegion="polite" style={{ marginBottom: 4 }}>
      <T v="heading">{main}</T>
      <T v="small" tone="soft">{sub}</T>
    </View>
  );
}

export function BarChart({ data, goal, unit, headline, sub, describe }: {
  data: Point[]; goal?: Goal; unit: string; headline: string; sub: string; describe: string;
}) {
  const t = useTheme();
  const { width, setWidth, picked, setPicked } = useChart();
  const plot = Math.max(0, width - LEFT - RIGHT);
  const top = Math.max(goal?.value ?? 0, ...data.map((d) => d.value ?? 0), 1);
  const ticks = niceTicks(0, top);
  const max = ticks[ticks.length - 1]!;
  const y = (v: number) => TOP + (H - TOP - BOTTOM) * (1 - v / max);
  const band = plot / Math.max(1, data.length);
  const bar = Math.max(2, Math.min(24, band - 2, band * 0.72));
  const showX = xLabels(data.length, plot);
  const sel = picked != null ? data[picked] : undefined;
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Readout main={sel ? (sel.value == null ? 'Nothing logged' : `${label(sel.value)} ${unit}`) : headline} sub={sel ? sel.detail ?? sel.label : sub} />
      <View accessible accessibilityRole="image" accessibilityLabel={describe}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => false}
        onResponderRelease={(e) => { const i = Math.floor((e.nativeEvent.locationX - LEFT) / band); setPicked(i < 0 || i >= data.length || i === picked ? null : i); }}>
        <View pointerEvents="none">
          {width > 0 ? (
            <Svg width={width} height={H}>
              {ticks.map((v) => (
                <G key={v}>
                  <Line x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} stroke={t.line} strokeWidth={1} />
                  <SvgText x={LEFT - 8} y={y(v) + 4} fontSize={12} fontFamily={font.regular} fill={t.soft} textAnchor="end">{label(v)}</SvgText>
                </G>
              ))}
              {data.map((d, i) => {
                const x = LEFT + band * i + (band - bar) / 2;
                const h = d.value ? y(0) - y(d.value) : 0;
                const r = Math.min(4, bar / 2, h);
                return (
                  <G key={i}>
                    {h > 0 ? <Path d={`M${x},${y(0)} v${-(h - r)} q0,${-r} ${r},${-r} h${bar - 2 * r} q${r},0 ${r},${r} v${h - r} z`} fill={t.ink} opacity={picked == null || picked === i ? 1 : 0.3} /> : null}
                    {showX(i) ? <SvgText x={x + bar / 2} y={H - 8} fontSize={12} fontFamily={font.regular} fill={t.soft} textAnchor={i === data.length - 1 && band < 40 ? 'end' : 'middle'}>{d.label}</SvgText> : null}
                  </G>
                );
              })}
              {goal ? <Line x1={LEFT} x2={width - RIGHT} y1={y(goal.value)} y2={y(goal.value)} stroke={t.soft} strokeWidth={1.5} strokeDasharray="6 4" /> : null}
            </Svg>
          ) : <View style={{ height: H }} />}
        </View>
      </View>
      {goal ? <T v="small" tone="soft">Dashed line: {goal.name}, {label(goal.value)} {unit}</T> : null}
    </View>
  );
}

export type LinePoint = { x: number; value: number; detail: string; label: string };

/** One series, with optional faint raw readings behind it when the line is a trend. */
export function LineChart({ points, raw, goal, unit, headline, sub, describe }: {
  points: LinePoint[]; raw?: number[]; goal?: Goal; unit: string; headline: string; sub: string; describe: string;
}) {
  const t = useTheme();
  const { width, setWidth, picked, setPicked } = useChart();
  const values = [...points.map((p) => p.value), ...(raw ?? []), ...(goal ? [goal.value] : [])];
  const lo = Math.min(...values), hi = Math.max(...values);
  const pad = (hi - lo) * 0.08 || hi * 0.02 || 1;
  const ticks = niceTicks(Math.max(0, lo - pad), hi + pad);
  const min = ticks[0]!, max = ticks[ticks.length - 1]!;
  const y = (v: number) => TOP + (H - TOP - BOTTOM) * (1 - (v - min) / (max - min));
  const x0 = points[0]?.x ?? 0, x1 = points[points.length - 1]?.x ?? 1;
  const plot = Math.max(0, width - LEFT - RIGHT - 6);
  const x = (v: number) => LEFT + 6 + (x1 === x0 ? plot / 2 : ((v - x0) / (x1 - x0)) * (plot - 6));
  const sel = picked != null ? points[picked] : undefined;
  const end = points[points.length - 1];
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Readout main={sel ? `${label(sel.value)} ${unit}` : headline} sub={sel ? sel.detail : sub} />
      <View accessible accessibilityRole="image" accessibilityLabel={describe} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => false}
        onResponderRelease={(e) => {
          const tx = e.nativeEvent.locationX;
          let best = 0;
          points.forEach((p, i) => { if (Math.abs(x(p.x) - tx) < Math.abs(x(points[best]!.x) - tx)) best = i; });
          setPicked(best === picked ? null : best);
        }}>
        <View pointerEvents="none">
          {width > 0 ? (
            <Svg width={width} height={H}>
              {ticks.map((v) => (
                <G key={v}>
                  <Line x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} stroke={t.line} strokeWidth={1} />
                  <SvgText x={LEFT - 8} y={y(v) + 4} fontSize={12} fontFamily={font.regular} fill={t.soft} textAnchor="end">{label(v)}</SvgText>
                </G>
              ))}
              {raw?.map((v, i) => <Circle key={i} cx={x(points[i]!.x)} cy={y(v)} r={2.5} fill={t.soft} opacity={0.6} />)}
              {goal ? <Line x1={LEFT} x2={width - RIGHT} y1={y(goal.value)} y2={y(goal.value)} stroke={t.soft} strokeWidth={1.5} strokeDasharray="6 4" /> : null}
              {points.length > 1 ? <Path d={points.map((p, i) => `${i ? 'L' : 'M'}${x(p.x)},${y(p.value)}`).join(' ')} stroke={t.ink} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" fill="none" /> : null}
              {sel ? <Rect x={x(sel.x) - 0.5} y={TOP} width={1} height={H - TOP - BOTTOM} fill={t.soft} /> : null}
              {(sel ?? end) ? <Circle cx={x((sel ?? end)!.x)} cy={y((sel ?? end)!.value)} r={5} fill={t.ink} stroke={t.bg} strokeWidth={2} /> : null}
              {points.length ? <SvgText x={LEFT} y={H - 8} fontSize={12} fontFamily={font.regular} fill={t.soft}>{points[0]!.label}</SvgText> : null}
              {points.length > 1 ? <SvgText x={width - RIGHT} y={H - 8} fontSize={12} fontFamily={font.regular} fill={t.soft} textAnchor="end">{end!.label}</SvgText> : null}
            </Svg>
          ) : <View style={{ height: H }} />}
        </View>
      </View>
      {goal ? <T v="small" tone="soft">Dashed line: {goal.name}, {label(goal.value)} {unit}</T> : null}
    </View>
  );
}

/** Ranked horizontal bars with the value at the end of each. */
export function RankedBars({ data }: { data: { name: string; value: number }[] }) {
  const t = useTheme();
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View style={{ gap: 6 }}>
      {data.map((d) => (
        <View key={d.name} accessible style={{ flexDirection: 'row', alignItems: 'center', minHeight: 28 }}>
          <T v="small" style={{ width: 96 }} numberOfLines={1}>{d.name}</T>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: `${(d.value / max) * 82}%`, height: 16, backgroundColor: t.ink, borderTopRightRadius: 4, borderBottomRightRadius: 4 }} />
            <T v="smallStrong" tabular>{d.value}</T>
          </View>
        </View>
      ))}
    </View>
  );
}
