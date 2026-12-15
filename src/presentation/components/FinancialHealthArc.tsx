import { StyleSheet, View } from 'react-native';

const RADIUS = 100;
const THICKNESS = 10;
const OUTER_RADIUS = RADIUS + THICKNESS / 2;
const DIAMETER = OUTER_RADIUS * 2;

interface FinancialHealthArcProps {
  ratio: number | null;
  trackColor: string;
  progressColor: string;
}

export function FinancialHealthArc({ ratio, trackColor, progressColor }: FinancialHealthArcProps) {
  const progress = ratio !== null && Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  const angle = Math.PI * progress;

  return (
    <View style={styles.arc} accessible={false} importantForAccessibility="no-hide-descendants">
      <View style={styles.halfClip}>
        <View style={[styles.ring, { borderColor: trackColor }]} />
        {progress > 0 && (
          <View style={[styles.rotation, { transform: [{ rotate: `${(progress - 1) * 180}deg` }] }]}>
            <View style={styles.halfClip}>
              <View style={[styles.ring, { borderColor: progressColor }]} />
            </View>
          </View>
        )}
      </View>
      <View style={[styles.cap, { left: 0, top: RADIUS, backgroundColor: trackColor }]} />
      <View style={[styles.cap, { left: RADIUS * 2, top: RADIUS, backgroundColor: trackColor }]} />
      {progress > 0 && <>
        <View style={[styles.cap, { left: 0, top: RADIUS, backgroundColor: progressColor }]} />
        <View style={[styles.cap, {
          left: RADIUS * (1 - Math.cos(angle)),
          top: RADIUS * (1 - Math.sin(angle)),
          backgroundColor: progressColor,
        }]} />
      </>}
    </View>
  );
}

// The rotated half-ring is clipped to the upper semicircle; only its ends need caps.
const styles = StyleSheet.create({
  arc: { pointerEvents: 'none', position: 'absolute', left: 7, top: 5, width: DIAMETER, height: OUTER_RADIUS + THICKNESS / 2 },
  halfClip: { position: 'absolute', left: 0, top: 0, width: DIAMETER, height: OUTER_RADIUS, overflow: 'hidden' },
  rotation: { position: 'absolute', left: 0, top: 0, width: DIAMETER, height: DIAMETER },
  ring: { position: 'absolute', left: 0, top: 0, width: DIAMETER, height: DIAMETER, borderWidth: THICKNESS, borderRadius: OUTER_RADIUS },
  cap: { position: 'absolute', width: THICKNESS, height: THICKNESS, borderRadius: THICKNESS / 2 },
});
