import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { AlarmPuzzleDifficulty, AlarmPuzzleType } from '@/types/alarm';

interface AlarmPuzzleChallengeProps {
  puzzleType: AlarmPuzzleType;
  difficulty: AlarmPuzzleDifficulty;
  onSolved: () => void;
}

type ConcretePuzzle = 'math' | 'memory' | 'sequence';

function pickConcretePuzzle(type: AlarmPuzzleType): ConcretePuzzle {
  if (type !== 'random') return type;
  const options: ConcretePuzzle[] = ['math', 'memory', 'sequence'];
  return options[Math.floor(Math.random() * options.length)];
}

function hapticSuccess() {
  if (Platform.OS !== 'web') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }
}

function hapticError() {
  if (Platform.OS !== 'web') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  }
}

function hapticTap() {
  if (Platform.OS !== 'web') {
    Haptics.selectionAsync().catch(() => {});
  }
}

// ============================================================================
// 1. Math Puzzle
// ============================================================================

interface MathProblem {
  prompt: string;
  answer: number;
}

function generateMathProblem(difficulty: AlarmPuzzleDifficulty): MathProblem {
  const rand = (min: number, max: number) =>
    Math.floor(Math.random() * (max - min + 1)) + min;

  if (difficulty === 'easy') {
    const a = rand(12, 48);
    const b = rand(11, 39);
    const add = Math.random() >= 0.4;
    if (add) {
      return { prompt: `${a} + ${b}`, answer: a + b };
    }
    const big = Math.max(a, b);
    const small = Math.min(a, b);
    return { prompt: `${big} − ${small}`, answer: big - small };
  }

  if (difficulty === 'medium') {
    const a = rand(4, 12);
    const b = rand(5, 14);
    const c = rand(6, 25);
    if (Math.random() >= 0.5) {
      return { prompt: `${a} × ${b} + ${c}`, answer: a * b + c };
    }
    const prod = a * b;
    const sub = Math.min(c, prod - 2);
    return { prompt: `${a} × ${b} − ${sub}`, answer: prod - sub };
  }

  // hard
  const a = rand(7, 16);
  const b = rand(6, 15);
  const c = rand(3, 9);
  const d = rand(4, 12);
  if (Math.random() >= 0.45) {
    return { prompt: `${a} × ${b} + ${c} × ${d}`, answer: a * b + c * d };
  }
  const left = a * b;
  const right = Math.min(c * d, left - 3);
  return { prompt: `${a} × ${b} − ${right}`, answer: left - right };
}

function MathChallenge({
  difficulty,
  onSolved,
}: {
  difficulty: AlarmPuzzleDifficulty;
  onSolved: () => void;
}) {
  const totalRounds = difficulty === 'easy' ? 1 : difficulty === 'medium' ? 2 : 3;
  const [round, setRound] = useState(1);
  const [problem, setProblem] = useState<MathProblem>(() =>
    generateMathProblem(difficulty)
  );
  const [input, setInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleDigit = (digit: string) => {
    hapticTap();
    setErrorMsg(null);
    setInput((prev) => (prev.length >= 5 ? prev : prev + digit));
  };

  const handleBackspace = () => {
    hapticTap();
    setErrorMsg(null);
    setInput((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    hapticTap();
    setErrorMsg(null);
    setInput('');
  };

  const handleSubmit = () => {
    if (!input.length) return;
    const parsed = Number(input);
    if (parsed === problem.answer) {
      hapticSuccess();
      if (round >= totalRounds) {
        onSolved();
      } else {
        setRound((r) => r + 1);
        setProblem(generateMathProblem(difficulty));
        setInput('');
        setErrorMsg(null);
      }
    } else {
      hapticError();
      setErrorMsg('Incorrect — try again');
      setInput('');
    }
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <View style={styles.puzzleBox}>
      <View style={styles.puzzleHeader}>
        <View style={styles.puzzleTitleRow}>
          <Ionicons name="calculator" size={16} color="#5EEAD4" />
          <Text style={styles.puzzleTitle}>Solve Math to Stop</Text>
        </View>
        <Text style={styles.roundText}>
          Round {round}/{totalRounds}
        </Text>
      </View>

      <View style={styles.equationCard}>
        <Text style={styles.equationText}>{problem.prompt} = ?</Text>
        <View
          style={[
            styles.answerBox,
            errorMsg ? styles.answerBoxError : null,
          ]}
        >
          <Text style={styles.answerText}>{input || '—'}</Text>
        </View>
        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
      </View>

      <View style={styles.keypadGrid}>
        {keys.map((k) => (
          <Pressable
            key={k}
            onPress={() => handleDigit(k)}
            style={({ pressed }) => [
              styles.keyBtn,
              { opacity: pressed ? 0.65 : 1 },
            ]}
          >
            <Text style={styles.keyText}>{k}</Text>
          </Pressable>
        ))}

        <Pressable
          onPress={handleClear}
          style={({ pressed }) => [
            styles.keyBtn,
            styles.keyBtnSecondary,
            { opacity: pressed ? 0.65 : 1 },
          ]}
        >
          <Text style={styles.keySecondaryText}>CLR</Text>
        </Pressable>

        <Pressable
          onPress={() => handleDigit('0')}
          style={({ pressed }) => [
            styles.keyBtn,
            { opacity: pressed ? 0.65 : 1 },
          ]}
        >
          <Text style={styles.keyText}>0</Text>
        </Pressable>

        <Pressable
          onPress={handleBackspace}
          style={({ pressed }) => [
            styles.keyBtn,
            styles.keyBtnSecondary,
            { opacity: pressed ? 0.65 : 1 },
          ]}
        >
          <Ionicons name="backspace-outline" size={20} color="#CBD5E1" />
        </Pressable>
      </View>

      <Pressable
        onPress={handleSubmit}
        disabled={!input.length}
        style={({ pressed }) => [
          styles.submitBtn,
          {
            opacity: !input.length ? 0.45 : pressed ? 0.85 : 1,
          },
        ]}
      >
        <Ionicons name="checkmark-circle" size={20} color="#042622" />
        <Text style={styles.submitBtnText}>Verify Answer</Text>
      </Pressable>
    </View>
  );
}

// ============================================================================
// 2. Pattern Memory Puzzle
// ============================================================================

function generatePattern(length: number): number[] {
  const result: number[] = [];
  while (result.length < length) {
    const next = Math.floor(Math.random() * 9);
    // Avoid immediate back-to-back identical tile so sequence is visually distinct
    if (result.length === 0 || result[result.length - 1] !== next) {
      result.push(next);
    }
  }
  return result;
}

function MemoryChallenge({
  difficulty,
  onSolved,
}: {
  difficulty: AlarmPuzzleDifficulty;
  onSolved: () => void;
}) {
  const totalRounds = difficulty === 'easy' ? 1 : 2;
  const seqLength = difficulty === 'easy' ? 4 : difficulty === 'medium' ? 5 : 6;

  const [round, setRound] = useState(1);
  const [pattern, setPattern] = useState<number[]>(() => generatePattern(seqLength));
  const [phase, setPhase] = useState<'showing' | 'input'>('showing');
  const [litTile, setLitTile] = useState<number | null>(null);
  const [wrongTile, setWrongTile] = useState<number | null>(null);
  const [userIndex, setUserIndex] = useState(0);
  const [playbackKey, setPlaybackKey] = useState(0);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((t) => clearTimeout(t));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    clearTimers();

    const stepMs = difficulty === 'hard' ? 430 : 520;
    const onMs = difficulty === 'hard' ? 280 : 340;

    pattern.forEach((tileIdx, idx) => {
      const startDelay = 380 + idx * stepMs;
      timersRef.current.push(
        setTimeout(() => {
          setLitTile(tileIdx);
        }, startDelay)
      );
      timersRef.current.push(
        setTimeout(() => {
          setLitTile(null);
        }, startDelay + onMs)
      );
    });

    const endDelay = 380 + pattern.length * stepMs + 140;
    timersRef.current.push(
      setTimeout(() => {
        setLitTile(null);
        setPhase('input');
      }, endDelay)
    );

    return clearTimers;
  }, [clearTimers, difficulty, pattern, playbackKey]);

  const handleReplay = () => {
    setPhase('showing');
    setLitTile(null);
    setWrongTile(null);
    setUserIndex(0);
    setPlaybackKey((k) => k + 1);
  };

  const handleTilePress = (tileIdx: number) => {
    if (phase !== 'input') return;

    if (pattern[userIndex] === tileIdx) {
      hapticTap();
      setLitTile(tileIdx);
      setTimeout(() => {
        setLitTile((curr) => (curr === tileIdx ? null : curr));
      }, 180);

      const nextIdx = userIndex + 1;
      if (nextIdx >= pattern.length) {
        hapticSuccess();
        if (round >= totalRounds) {
          onSolved();
        } else {
          setRound((r) => r + 1);
          setPhase('showing');
          setLitTile(null);
          setWrongTile(null);
          setUserIndex(0);
          setPattern(generatePattern(seqLength));
        }
      } else {
        setUserIndex(nextIdx);
      }
    } else {
      hapticError();
      setWrongTile(tileIdx);
      setPhase('showing');
      setTimeout(() => {
        setWrongTile(null);
        setLitTile(null);
        setUserIndex(0);
        setPlaybackKey((k) => k + 1);
      }, 550);
    }
  };

  return (
    <View style={styles.puzzleBox}>
      <View style={styles.puzzleHeader}>
        <View style={styles.puzzleTitleRow}>
          <Ionicons name="grid" size={16} color="#5EEAD4" />
          <Text style={styles.puzzleTitle}>Repeat the Pattern</Text>
        </View>
        <Text style={styles.roundText}>
          Round {round}/{totalRounds}
        </Text>
      </View>

      <View style={styles.memoryStatusRow}>
        <Text style={styles.memoryStatusText}>
          {wrongTile !== null
            ? 'Wrong tile — watch again!'
            : phase === 'showing'
              ? 'Watch the highlighted tiles...'
              : `Tap tile ${userIndex + 1} of ${pattern.length}`}
        </Text>
        {phase === 'input' ? (
          <Pressable
            onPress={handleReplay}
            style={styles.replayBtn}
          >
            <Ionicons name="refresh" size={13} color="#5EEAD4" />
            <Text style={styles.replayText}>Replay</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.memoryGrid}>
        {Array.from({ length: 9 }, (_, idx) => {
          const isLit = litTile === idx;
          const isWrong = wrongTile === idx;
          return (
            <Pressable
              key={idx}
              onPress={() => handleTilePress(idx)}
              disabled={phase !== 'input'}
              style={({ pressed }) => [
                styles.memoryTile,
                isLit && styles.memoryTileLit,
                isWrong && styles.memoryTileWrong,
                pressed && phase === 'input' && { transform: [{ scale: 0.94 }] },
              ]}
            >
              <View
                style={[
                  styles.memoryDot,
                  isLit && styles.memoryDotLit,
                  isWrong && styles.memoryDotWrong,
                ]}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// ============================================================================
// 3. Number Sort Tap Puzzle
// ============================================================================

function generateShuffledNumbers(count: number): number[] {
  const arr = Array.from({ length: count }, (_, i) => i + 1);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function SequenceChallenge({
  difficulty,
  onSolved,
}: {
  difficulty: AlarmPuzzleDifficulty;
  onSolved: () => void;
}) {
  const count = difficulty === 'easy' ? 6 : difficulty === 'medium' ? 9 : 12;
  const totalRounds = difficulty === 'hard' ? 2 : 1;

  const [round, setRound] = useState(1);
  const [numbers, setNumbers] = useState<number[]>(() =>
    generateShuffledNumbers(count)
  );
  const [nextExpected, setNextExpected] = useState(1);
  const [wrongValue, setWrongValue] = useState<number | null>(null);

  const handlePress = (num: number) => {
    if (num < nextExpected) return;

    if (num === nextExpected) {
      hapticTap();
      setWrongValue(null);
      if (num >= count) {
        hapticSuccess();
        if (round >= totalRounds) {
          onSolved();
        } else {
          setRound((r) => r + 1);
          setNumbers(generateShuffledNumbers(count));
          setNextExpected(1);
        }
      } else {
        setNextExpected(num + 1);
      }
    } else {
      hapticError();
      setWrongValue(num);
      setTimeout(() => {
        setWrongValue((curr) => (curr === num ? null : curr));
      }, 420);
    }
  };

  return (
    <View style={styles.puzzleBox}>
      <View style={styles.puzzleHeader}>
        <View style={styles.puzzleTitleRow}>
          <Ionicons name="keypad" size={16} color="#5EEAD4" />
          <Text style={styles.puzzleTitle}>Tap 1 → {count} in Order</Text>
        </View>
        <Text style={styles.roundText}>
          Round {round}/{totalRounds}
        </Text>
      </View>

      <Text style={styles.memoryStatusText}>
        {wrongValue !== null
          ? `Wrong! Find and tap ${nextExpected}`
          : `Next number: ${nextExpected}`}
      </Text>

      <View style={styles.sequenceGrid}>
        {numbers.map((num) => {
          const isCleared = num < nextExpected;
          const isWrong = wrongValue === num;
          return (
            <Pressable
              key={num}
              onPress={() => handlePress(num)}
              disabled={isCleared}
              style={({ pressed }) => [
                styles.seqTile,
                isCleared && styles.seqTileCleared,
                isWrong && styles.seqTileWrong,
                pressed && !isCleared && { opacity: 0.72 },
              ]}
            >
              <Text
                style={[
                  styles.seqTileText,
                  isCleared && styles.seqTileTextCleared,
                ]}
              >
                {num}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// ============================================================================
// Wrapper
// ============================================================================

export function AlarmPuzzleChallenge({
  puzzleType,
  difficulty,
  onSolved,
}: AlarmPuzzleChallengeProps) {
  const [resolvedType] = useState<ConcretePuzzle>(() =>
    pickConcretePuzzle(puzzleType)
  );

  if (resolvedType === 'memory') {
    return <MemoryChallenge difficulty={difficulty} onSolved={onSolved} />;
  }
  if (resolvedType === 'sequence') {
    return <SequenceChallenge difficulty={difficulty} onSolved={onSolved} />;
  }
  return <MathChallenge difficulty={difficulty} onSolved={onSolved} />;
}

const styles = StyleSheet.create({
  puzzleBox: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: 22,
    padding: 16,
    gap: 12,
  },
  puzzleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  puzzleTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  puzzleTitle: {
    color: '#ECF7F4',
    fontSize: 14.5,
    fontWeight: '800',
  },
  roundText: {
    color: '#94B8AE',
    fontSize: 12,
    fontWeight: '700',
  },
  equationCard: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  equationText: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  answerBox: {
    minWidth: 140,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    borderWidth: 1.5,
    borderColor: 'rgba(94, 234, 212, 0.45)',
    alignItems: 'center',
  },
  answerBoxError: {
    borderColor: '#EF4444',
    backgroundColor: 'rgba(220, 38, 38, 0.18)',
  },
  answerText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 12,
    fontWeight: '700',
  },
  keypadGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
  },
  keyBtn: {
    width: '31.2%',
    height: 46,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyBtnSecondary: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  keyText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
  },
  keySecondaryText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '800',
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#14B8A6',
    borderRadius: 15,
    paddingVertical: 14,
    marginTop: 2,
  },
  submitBtnText: {
    color: '#042622',
    fontSize: 15.5,
    fontWeight: '800',
  },
  memoryStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  memoryStatusText: {
    color: '#CBE5DF',
    fontSize: 13,
    fontWeight: '600',
  },
  replayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(20, 184, 166, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.35)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  replayText: {
    color: '#5EEAD4',
    fontSize: 11.5,
    fontWeight: '700',
  },
  memoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'space-between',
  },
  memoryTile: {
    width: '30.5%',
    aspectRatio: 1.25,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  memoryTileLit: {
    backgroundColor: 'rgba(20, 184, 166, 0.42)',
    borderColor: '#5EEAD4',
  },
  memoryTileWrong: {
    backgroundColor: 'rgba(220, 38, 38, 0.35)',
    borderColor: '#F87171',
  },
  memoryDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  memoryDotLit: {
    backgroundColor: '#5EEAD4',
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  memoryDotWrong: {
    backgroundColor: '#FCA5A5',
  },
  sequenceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
  },
  seqTile: {
    width: '31%',
    height: 56,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.11)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  seqTileCleared: {
    backgroundColor: 'rgba(16, 185, 129, 0.22)',
    borderColor: 'rgba(52, 211, 153, 0.5)',
  },
  seqTileWrong: {
    backgroundColor: 'rgba(220, 38, 38, 0.35)',
    borderColor: '#F87171',
  },
  seqTileText: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '800',
  },
  seqTileTextCleared: {
    color: '#6EE7B7',
    opacity: 0.65,
  },
});
