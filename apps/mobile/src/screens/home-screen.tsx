import { Link } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { MOBILE_API_BASE_URL, mobileApiClient } from '@/lib/api';

export function HomeScreen() {
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => mobileApiClient.getMe(),
    retry: false,
  });

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>10K SOAT Mobile Verification Shell</Text>
      <Text>API: {MOBILE_API_BASE_URL}</Text>
      <Text style={styles.note}>
        10,000 hours is a customizable tracking benchmark, not a scientific guarantee of mastery.
      </Text>

      <View style={styles.nav}>
        <Link href="/auth">Go to Auth</Link>
        <Link href="/skills">Go to Skills</Link>
        <Link href="/timer">Go to Timer</Link>
        <Link href="/sync">Go to Sync</Link>
      </View>

      <Text style={styles.subheading}>Session State</Text>
      <Text>{meQuery.isSuccess ? JSON.stringify(meQuery.data.data, null, 2) : 'Not signed in'}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  heading: { fontSize: 18, fontWeight: '600' },
  subheading: { fontSize: 15, fontWeight: '600', marginTop: 8 },
  note: { fontSize: 12 },
  nav: { gap: 8, marginVertical: 8 },
});
