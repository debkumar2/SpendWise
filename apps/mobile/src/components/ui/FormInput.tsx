import React from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { COLORS, RADII, SPACING } from '../../theme/tokens';

interface FormInputProps extends TextInputProps {
  label: string;
  error?: string;
  helperText?: string;
}

export function FormInput({
  label,
  error,
  helperText,
  style,
  ...rest
}: FormInputProps): React.JSX.Element {
  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={COLORS.textMuted}
        accessibilityLabel={label}
        style={[
          styles.input,
          rest.multiline && styles.multiline,
          error ? styles.inputError : undefined,
          style,
        ]}
        {...rest}
      />
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: SPACING.md,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xxs + 2,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 2,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  multiline: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  inputError: {
    borderColor: COLORS.danger,
  },
  errorText: {
    marginTop: SPACING.xxs,
    fontSize: 12,
    color: COLORS.danger,
    fontWeight: '500',
  },
  helperText: {
    marginTop: SPACING.xxs,
    fontSize: 12,
    color: COLORS.textMuted,
  },
});
