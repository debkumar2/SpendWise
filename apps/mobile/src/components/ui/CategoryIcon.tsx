import {
  ArrowLeftRight,
  Briefcase,
  Building2,
  Car,
  Film,
  GraduationCap,
  Heart,
  HeartPulse,
  Laptop,
  Layers,
  Receipt,
  ShoppingBag,
  Tag,
  TrendingUp,
  User,
  Utensils,
  Wallet,
} from 'lucide-react-native';
import React from 'react';
import { StyleSheet, View } from 'react-native';

interface CategoryIconProps {
  icon: string;
  color: string;
  size?: number;
}

export function CategoryIcon({
  icon,
  color,
  size = 18,
}: CategoryIconProps): React.JSX.Element {
  const renderIcon = () => {
    switch (icon) {
      case 'utensils':
        return <Utensils size={size} color={color} />;
      case 'car':
        return <Car size={size} color={color} />;
      case 'user':
        return <User size={size} color={color} />;
      case 'shopping-bag':
        return <ShoppingBag size={size} color={color} />;
      case 'receipt':
        return <Receipt size={size} color={color} />;
      case 'film':
        return <Film size={size} color={color} />;
      case 'heart-pulse':
        return <HeartPulse size={size} color={color} />;
      case 'graduation-cap':
        return <GraduationCap size={size} color={color} />;
      case 'layers':
        return <Layers size={size} color={color} />;
      case 'briefcase':
        return <Briefcase size={size} color={color} />;
      case 'laptop':
        return <Laptop size={size} color={color} />;
      case 'building-2':
        return <Building2 size={size} color={color} />;
      case 'trending-up':
        return <TrendingUp size={size} color={color} />;
      case 'wallet':
        return <Wallet size={size} color={color} />;
      case 'heart':
        return <Heart size={size} color={color} />;
      case 'arrow-left-right':
        return <ArrowLeftRight size={size} color={color} />;
      default:
        return <Tag size={size} color={color} />;
    }
  };

  return (
    <View style={[styles.badge, { backgroundColor: `${color}1A` }]}>
      {renderIcon()}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
