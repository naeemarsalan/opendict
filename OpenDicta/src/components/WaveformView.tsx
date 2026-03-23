import React, {useEffect, useRef} from 'react';
import {View, StyleSheet, Animated} from 'react-native';
import {theme} from '../theme/theme';

interface WaveformViewProps {
  amplitudes?: number[];
  isAnimating?: boolean;
  barCount?: number;
  height?: number;
}

export function WaveformView({
  amplitudes,
  isAnimating = false,
  barCount = 40,
  height = 100,
}: WaveformViewProps) {
  const animatedValues = useRef(
    Array.from({length: barCount}, () => new Animated.Value(0.3)),
  ).current;

  useEffect(() => {
    if (isAnimating) {
      const animations = animatedValues.map((val, i) =>
        Animated.loop(
          Animated.sequence([
            Animated.timing(val, {
              toValue: 0.2 + Math.random() * 0.8,
              duration: 300 + Math.random() * 400,
              useNativeDriver: false,
            }),
            Animated.timing(val, {
              toValue: 0.1 + Math.random() * 0.3,
              duration: 300 + Math.random() * 400,
              useNativeDriver: false,
            }),
          ]),
        ),
      );
      Animated.stagger(50, animations).start();
      return () => animations.forEach(a => a.stop());
    }
  }, [isAnimating, animatedValues]);

  const data = amplitudes || Array.from({length: barCount}, () => 0.3);

  return (
    <View style={[styles.container, {height}]}>
      {data.slice(0, barCount).map((amp, i) => {
        const barHeight = isAnimating
          ? animatedValues[i].interpolate({
              inputRange: [0, 1],
              outputRange: [4, height],
            })
          : amp * height;

        return (
          <Animated.View
            key={i}
            style={[
              styles.bar,
              {
                height: barHeight,
                backgroundColor: theme.colors.textSecondary,
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  bar: {
    width: 3,
    borderRadius: 1.5,
    minHeight: 4,
  },
});
