import { ScrollView } from 'react-native';
import type { ComponentProps } from 'react';
import { AppText } from './AppText';

type Props = Omit<ComponentProps<typeof AppText>, 'children' | 'numberOfLines'> & { value: string; centered?: boolean };
/** Preserve every digit; horizontal overflow is readable even at large system font sizes. */
export function MoneyValue({ value, style, centered = false, ...props }: Props) {
  return <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator style={{ flexGrow: 0, alignSelf: 'stretch' }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: centered ? 'center' : 'flex-start' }}>
    <AppText {...props} numberOfLines={1} style={[{ fontVariant: ['tabular-nums'], flexShrink: 0 }, style]}>{value}</AppText>
  </ScrollView>;
}
