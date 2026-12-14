import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, StyleSheet } from 'react-native';
import { ThemePalette } from '../theme/colors';
import { MobileAPI } from '../services/api';

interface Props {
  colors: ThemePalette;
}

const SAMPLE_QUESTIONS = [
  'How much did I spend this month?',
  'Which category has the highest expenses?',
  'How much money can I save?',
  'What payments are due next week?',
  'Compare this month with the previous month.',
];

export const AssistantMobileTab: React.FC<Props> = ({ colors }) => {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([
    {
      role: 'assistant',
      text: 'Ask any question about your My Money Notes income, expenses, budgets, savings goals, or upcoming payments. Answers use only your verified account records.',
    },
  ]);

  const sendQuery = async (qText?: string) => {
    const q = (qText ?? question).trim();
    if (!q || loading) return;
    if (!qText) setQuestion('');

    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setLoading(true);
    try {
      const res = await MobileAPI.queryAssistant(q);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: res.answer || 'No matching summary found.' },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: err.message || 'Unable to reach AI Assistant.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, padding: 14 }}>
      <View style={[styles.notice, { backgroundColor: colors.primarySubtle, borderColor: colors.border }]}>
        <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>
          Private & Read-Only: Computed strictly from your account records. Not investment advice.
        </Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40, marginVertical: 8 }}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {SAMPLE_QUESTIONS.map((q) => (
            <TouchableOpacity
              key={q}
              onPress={() => sendQuery(q)}
              style={[styles.chip, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>{q}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      <ScrollView style={{ flex: 1, marginVertical: 6 }}>
        {messages.map((m, idx) => (
          <View
            key={idx}
            style={[
              styles.bubble,
              m.role === 'user'
                ? { alignSelf: 'flex-end', backgroundColor: colors.primary }
                : { alignSelf: 'flex-start', backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
            ]}
          >
            <Text style={{ color: m.role === 'user' ? '#FFF' : colors.text, fontSize: 13, lineHeight: 19 }}>
              {m.text}
            </Text>
          </View>
        ))}
        {loading && <ActivityIndicator color={colors.primary} style={{ marginTop: 8 }} />}
      </ScrollView>

      <View style={{ flexDirection: 'row', gap: 8, paddingTop: 6 }}>
        <TextInput
          placeholder="Ask about spending, budgets, dues..."
          placeholderTextColor={colors.textMuted}
          value={question}
          onChangeText={setQuestion}
          style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
        />
        <TouchableOpacity onPress={() => sendQuery()} style={[styles.sendBtn, { backgroundColor: colors.primary }]}>
          <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 13 }}>Ask</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  notice: { padding: 10, borderRadius: 12, borderWidth: 1 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, height: 34 },
  bubble: { maxWidth: '88%', padding: 12, borderRadius: 14, marginBottom: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
  sendBtn: { paddingHorizontal: 18, justifyContent: 'center', borderRadius: 12 },
});
