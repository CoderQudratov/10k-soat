import { useState } from 'react';
import { Button, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mobileApiClient } from '@/lib/api';

export function SkillsScreen() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [targetHours, setTargetHours] = useState('10000');

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => mobileApiClient.listUserSkills(),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      mobileApiClient.createUserSkill({
        customName: name,
        targetHours: Number(targetHours) || 10000,
      }),
    onSuccess: () => {
      setName('');
      queryClient.invalidateQueries({ queryKey: ['skills'] });
    },
  });

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <TextInput style={styles.input} placeholder="Skill name" value={name} onChangeText={setName} />
      <TextInput style={styles.input} placeholder="Target hours" value={targetHours} onChangeText={setTargetHours} keyboardType="numeric" />
      <Button title="Create Skill" onPress={() => createMutation.mutate()} />
      <Text>{skillsQuery.data ? JSON.stringify(skillsQuery.data.data, null, 2) : 'Loading...'}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10 },
  input: { borderWidth: 1, borderColor: '#ccc', padding: 8 },
});
