import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import type { CategoryIcon } from '../../domain/services/categoryPreferences';
import { categoryGlyphColor, categoryVisualIcon } from '../models/categoryPresentation';
import { useAppTheme } from '../theme/AppThemeProvider';

type VisualCategory = { id: string; parentId?: string; usageId?: string; icon?: CategoryIcon; color?: string };

export function CategoryMark({ category, parent, compact = false }: { category: VisualCategory; parent?: VisualCategory; compact?: boolean }) {
  const { theme } = useAppTheme();
  return <View accessible={false} style={{
    width: compact ? 32 : 40, height: compact ? 32 : 40, borderRadius: compact ? 9 : 12,
    backgroundColor: category.color ?? theme.colors.accentSurface, borderWidth: 1,
    borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  }}>
    <Ionicons name={categoryVisualIcon(category, parent)} size={compact ? 18 : 23}
      color={category.color ? categoryGlyphColor(category.color) : theme.colors.primary}/>
  </View>;
}
