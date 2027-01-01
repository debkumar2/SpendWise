/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AccessibleAfterFirstUnlockThisDeviceOnly',
  },
  setGenericPassword: jest.fn().mockResolvedValue({ service: 'com.spendwise.auth.jwt' }),
  getGenericPassword: jest.fn().mockResolvedValue(false),
  resetGenericPassword: jest.fn().mockResolvedValue(true),
}));

jest.mock('react-native-gesture-handler', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return {
    GestureHandlerRootView: ({
      children,
      ...props
    }: {
      children: React.ReactNode;
    }) => ReactLib.createElement(View, props, children),
  };
});

jest.mock('react-native-screens', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  const actual = jest.requireActual('react-native-screens');
  const PassThrough = ({ children }: { children?: React.ReactNode }) =>
    ReactLib.createElement(View, null, children);

  return {
    ...actual,
    enableScreens: jest.fn(),
    compatibilityFlags: {
      usesNewAndroidHeaderHeightImplementation: true,
    },
    Screen: PassThrough,
    ScreenContainer: PassThrough,
    ScreenStack: PassThrough,
    ScreenStackItem: PassThrough,
    ScreenContentWrapper: PassThrough,
    ScreenStackHeaderConfig: () => null,
    NativeScreen: PassThrough,
    NativeScreenContainer: PassThrough,
    NativeScreenNavigationContainer: PassThrough,
  };
});

jest.mock('react-native-reanimated', () => ({
  default: { call: jest.fn() },
  useSharedValue: jest.fn((v) => ({ value: v })),
  useAnimatedStyle: jest.fn(() => ({})),
}));

jest.mock('react-native-skia', () => ({
  matchFont: jest.fn(() => ({})),
}));

jest.mock('victory-native', () => ({
  CartesianChart: 'CartesianChart',
  BarGroup: Object.assign(() => null, { Bar: () => null }),
  Line: () => null,
  PolarChart: 'PolarChart',
  Pie: { Chart: () => null },
}));

jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  isErrorWithCode: jest.fn(() => false),
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
  types: {
    csv: 'text/csv',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pdf: 'application/pdf',
    json: 'application/json',
    allFiles: '*/*',
  },
}));

jest.mock('lucide-react-native', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '__esModule') {
          return true;
        }
        return () => ReactLib.createElement(View, null);
      },
    },
  );
});

test('renders SpendWise authentication flow when unauthenticated', async () => {
  jest.useFakeTimers();
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  try {
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<App />);
      await Promise.resolve();
      await Promise.resolve();
    });
    const json = JSON.stringify(tree?.toJSON());
    expect(json).toContain('SpendWise');
    expect(json).toContain('Welcome back');
    expect(json).toContain('Create an account');
  } finally {
    await ReactTestRenderer.act(async () => {
      tree?.unmount();
    });
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  }
});
