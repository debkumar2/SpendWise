import { NativeModules } from 'react-native';

interface SpendWiseNotificationsNative {
  hasNotificationPermission(): Promise<boolean>;
  requestNotificationPermission(): Promise<boolean>;
  showLocalNotification(
    title: string,
    body: string,
    channelId: string | null,
    notificationId: number,
  ): Promise<boolean>;
}

const nativeNotif = NativeModules.SpendWiseNotifications as
  | SpendWiseNotificationsNative
  | undefined;

export const notificationsBridge = {
  async hasPermission(): Promise<boolean> {
    if (!nativeNotif) return false;
    return nativeNotif.hasNotificationPermission();
  },

  async requestPermission(): Promise<boolean> {
    if (!nativeNotif) return false;
    return nativeNotif.requestNotificationPermission();
  },

  async showLocalNotification(
    title: string,
    body: string,
    channel: 'spendwise_alerts' | 'spendwise_reminders' = 'spendwise_alerts',
    notificationId = Math.floor(Date.now() % 1000000),
  ): Promise<boolean> {
    if (!nativeNotif) return false;
    return nativeNotif.showLocalNotification(title, body, channel, notificationId);
  },
};
