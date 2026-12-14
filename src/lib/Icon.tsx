import React from 'react';
import { Text, Platform } from 'react-native';

type Props = {
  name: string;
  size?: number;
  color?: string;
};

const emojiMap: Record<string, string> = {
  menu: '☰',
  logout: 'logout',
  check: '✓',
  login: '🔓',
  'pending-actions': '⏳',
  'local-shipping': '🚚',
  'assign': 'assign',
  'send to': 'send to',
  schedule: '🕒',
  'check-circle': 'complete',
  'expand-more': '▾',
  'expand-less': '▴',
  expand_more: '▾',
  expand_less: '▴',
  visibility: 'view',
  'eye-outline': '◉',
  person: '👤',
  'person-add': '👤+',
  call: 'call',
  'phone-handset': '☎',
  'swap-horiz': '⇄',
  'more-vert': '⋮',
  phone: 'phone',
  close: '✕',
  'arrow-back': '←',
  receipt: '🧾',
  'location-on': '📍',
  'access-time': '🕒',
  calculate: '🧮',
};

let NativeMaterialIcons: any = null;
const nativeIconAliases: Record<string, string> = {
  'eye-outline': 'visibility',
  'phone-handset': 'call',
};

try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const icons = require('@expo/vector-icons');
  NativeMaterialIcons = icons && icons.MaterialIcons;
} catch (e) {
  NativeMaterialIcons = null;
}

export default function MaterialIcon({ name, size = 16, color = '#000' }: Props) {
  const isWeb = Platform?.OS === 'web' || typeof window !== 'undefined';
  if (!isWeb && NativeMaterialIcons) {
    return <NativeMaterialIcons name={nativeIconAliases[name] || name} size={size} color={color} />;
  }

  const emoji = emojiMap[name] || '•';
  return <Text style={{ fontSize: size, color }}>{emoji}</Text>;
}
