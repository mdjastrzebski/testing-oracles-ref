import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Button, Card, EmptyState, TextField } from '@/components/ui';
import { getProduct } from '@/data/api';
import { useColors, useT } from '@/state/prefs';
import { useAppState, useCurrentUser, useDispatch } from '@/state/store';
import { minLength, validate, type Errors } from '@/state/validation';
import { MIN_TOUCH, space } from '@/theme/tokens';

/** "Alex Morgan" → "Alex M." */
function shortName(name: string) {
  const [first, last] = name.trim().split(/\s+/);
  return last ? `${first} ${last[0]}.` : first;
}

export default function WriteReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const colors = useColors();
  const dispatch = useDispatch();
  const user = useCurrentUser();
  const { reviews } = useAppState();
  const product = getProduct(id);

  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState<Errors<'body'>>({});
  const [ratingError, setRatingError] = useState(false);

  if (!product || !user) {
    return <EmptyState testID="review-unavailable" title={t('reviews.signIn')} body="" />;
  }

  function submit() {
    const found = validate({ body }, { body: minLength(10, 'review.error.body') });
    setErrors(found);
    setRatingError(rating === 0);
    if (rating === 0 || Object.keys(found).length > 0) return;
    dispatch({
      type: 'reviews/add',
      review: {
        id: `r${100 + reviews.length}`,
        productId: product!.id,
        author: shortName(user!.name),
        rating,
        title: title.trim(),
        body: body.trim(),
        date: new Date().toISOString(),
      },
    });
    router.back();
  }

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.background }]}
      behavior="padding">
      <ScrollView
        testID="review-form"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <AppText variant="bodyStrong">{product.name}</AppText>
        <Card style={styles.card}>
          <AppText variant="caption" muted>
            {t('review.rating')}
          </AppText>
          <View style={styles.stars} accessibilityRole="radiogroup">
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                testID={`review-star-${n}`}
                accessibilityRole="radio"
                accessibilityLabel={t('review.stars', { count: n })}
                accessibilityState={{ checked: rating === n }}
                onPress={() => {
                  setRating(n);
                  setRatingError(false);
                }}
                style={styles.star}>
                <AppText variant="display" color={n <= rating ? colors.warning : colors.border}>
                  ★
                </AppText>
              </Pressable>
            ))}
          </View>
          {ratingError ? (
            <AppText testID="review-rating-error" variant="caption" color={colors.danger}>
              {t('review.error.rating')}
            </AppText>
          ) : null}
          <TextField testID="review-headline" label={t('review.headline')} value={title} onChangeText={setTitle} />
          <TextField
            testID="review-body"
            label={t('review.body')}
            value={body}
            onChangeText={(text) => {
              setBody(text);
              setErrors({});
            }}
            error={errors.body ? t(errors.body) : undefined}
            multiline
          />
        </Card>
        <Button testID="review-submit" label={t('review.submit')} onPress={submit} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.lg, gap: space.lg },
  card: { padding: space.lg, gap: space.md },
  stars: { flexDirection: 'row', gap: space.xs },
  star: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
});
