import React, { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ClipboardCheck, Play, RotateCcw, Trophy } from 'lucide-react';
import { useGameScore } from './useGameScore';
import './TimesTablesSprintGame.css';

interface TimesTablesSprintProps { onClose?: () => void; }
type TableChoice = number | 'mixed';
type Operation = 'multiply' | 'add' | 'subtract' | 'divide';
type ExamDifficulty = 'easy' | 'medium' | 'hard';
type GameMode = 'sprint' | 'exam';
type GameStatus = 'start' | 'exam-setup' | 'playing' | 'exam-playing' | 'finished' | 'exam-finished';
interface Question { a: number; b: number; operation: Operation; answer: number; }

const EXAM_TOTAL = 40;
const EXAM_OPERATIONS: Operation[] = ['multiply', 'add', 'subtract', 'divide'];
const OPERATION_SYMBOLS: Record<Operation, string> = { multiply: '×', add: '+', subtract: '−', divide: '÷' };
const OPERATION_LABELS: Record<Operation, string> = { multiply: 'Multiplicar', add: 'Sumar', subtract: 'Restar', divide: 'Dividir' };
const EXAM_DIFFICULTIES: Record<ExamDifficulty, { label: string; description: string }> = {
  easy: { label: 'Fácil', description: 'Números pequeños para entrar en calor.' },
  medium: { label: 'Medio', description: 'Cuentas variadas con un reto equilibrado.' },
  hard: { label: 'Difícil', description: 'Cálculo rápido con números más grandes.' },
};

const randomInt = (min: number, max: number): number => min + Math.floor(Math.random() * (max - min + 1));

const shuffle = <T,>(items: T[]): T[] => {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
};

const makeQuestion = (operation: Operation, table: TableChoice): Question => {
  if (operation === 'multiply') {
    const a = table === 'mixed' ? randomInt(2, 12) : table;
    const b = randomInt(2, 11);
    return { a, b, operation, answer: a * b };
  }
  if (operation === 'add') {
    const a = randomInt(1, 50);
    const b = randomInt(1, 50);
    return { a, b, operation, answer: a + b };
  }
  if (operation === 'subtract') {
    const a = randomInt(10, 99);
    const b = randomInt(1, a);
    return { a, b, operation, answer: a - b };
  }
  const b = randomInt(2, 12);
  const answer = randomInt(2, 11);
  return { a: b * answer, b, operation, answer };
};

const makeExamQuestion = (difficulty: ExamDifficulty, operation: Operation): Question => {
  if (operation === 'multiply') {
    const ranges: Record<ExamDifficulty, [number, number]> = {
      easy: [2, 5], medium: [2, 8], hard: [6, 12],
    };
    const [min, max] = ranges[difficulty];
    const a = randomInt(min, max);
    const b = randomInt(2, difficulty === 'hard' ? 12 : 10);
    return { a, b, operation, answer: a * b };
  }

  if (operation === 'add') {
    const ranges: Record<ExamDifficulty, [number, number]> = {
      easy: [1, 20], medium: [10, 60], hard: [50, 200],
    };
    const [min, max] = ranges[difficulty];
    const a = randomInt(min, max);
    const b = randomInt(min, max);
    return { a, b, operation, answer: a + b };
  }

  if (operation === 'subtract') {
    const ranges: Record<ExamDifficulty, [number, number]> = {
      easy: [10, 40], medium: [30, 100], hard: [100, 300],
    };
    const [min, max] = ranges[difficulty];
    const a = randomInt(min, max);
    const b = randomInt(1, a);
    return { a, b, operation, answer: a - b };
  }

  const divisorRanges: Record<ExamDifficulty, [number, number]> = {
    easy: [2, 5], medium: [3, 9], hard: [4, 12],
  };
  const answerRanges: Record<ExamDifficulty, [number, number]> = {
    easy: [2, 10], medium: [3, 15], hard: [5, 25],
  };
  const divisor = randomInt(...divisorRanges[difficulty]);
  const answer = randomInt(...answerRanges[difficulty]);
  return { a: divisor * answer, b: divisor, operation, answer };
};

const makeExamQuestions = (difficulty: ExamDifficulty): Question[] => {
  // Diez preguntas de cada operación garantizan una mezcla completa y justa.
  const operations = EXAM_OPERATIONS.flatMap((operation) => Array.from({ length: 10 }, () => operation));
  return shuffle(operations).map((operation) => makeExamQuestion(difficulty, operation));
};

export default function TimesTablesSprintGame({ onClose }: TimesTablesSprintProps) {
  const [operation, setOperation] = useState<Operation>('multiply');
  const [table, setTable] = useState<TableChoice>(2);
  const [question, setQuestion] = useState<Question>(() => makeQuestion('multiply', 2));
  const [answer, setAnswer] = useState('');
  const [timeLeft, setTimeLeft] = useState(60);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [status, setStatus] = useState<GameStatus>('start');
  const [mode, setMode] = useState<GameMode>('sprint');
  const [examDifficulty, setExamDifficulty] = useState<ExamDifficulty>('easy');
  const [examQuestions, setExamQuestions] = useState<Question[]>([]);
  const [examIndex, setExamIndex] = useState(0);
  const [examCorrect, setExamCorrect] = useState(0);
  const [examScore, setExamScore] = useState<number | null>(null);
  const [feedback, setFeedback] = useState('Elige una tabla y empieza el sprint.');
  const answerRef = useRef<HTMLInputElement | null>(null);
  const scoreRef = useRef(0);
  const { bestScore, saving, saveScore } = useGameScore('times-tables-sprint', 'pideya-game-times-tables-best-v1');

  const finish = useCallback(() => {
    setStatus('finished');
    setFeedback('¡Tiempo! Revisa tu puntuación y vuelve a intentarlo.');
    void saveScore(scoreRef.current, 1);
  }, [saveScore]);

  useEffect(() => {
    if (status !== 'playing') return undefined;
    const timer = window.setInterval(() => {
      setTimeLeft((value) => {
        if (value <= 1) {
          window.clearInterval(timer);
          finish();
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [finish, status]);

  const startGame = (nextTable: TableChoice = table, nextOperation: Operation = operation) => {
    setMode('sprint');
    setTable(nextTable);
    setOperation(nextOperation);
    setQuestion(makeQuestion(nextOperation, nextTable));
    setAnswer('');
    setTimeLeft(60);
    setScore(0);
    scoreRef.current = 0;
    setStreak(0);
    setStatus('playing');
    setFeedback('¡Responde tantas como puedas!');
    window.setTimeout(() => answerRef.current?.focus(), 0);
  };

  const openExam = () => {
    setMode('exam');
    setExamScore(null);
    setStatus('exam-setup');
  };

  const startExam = (difficulty: ExamDifficulty = examDifficulty) => {
    const questions = makeExamQuestions(difficulty);
    setMode('exam');
    setExamDifficulty(difficulty);
    setExamQuestions(questions);
    setExamIndex(0);
    setExamCorrect(0);
    setExamScore(null);
    setQuestion(questions[0]);
    setAnswer('');
    setStatus('exam-playing');
    setFeedback('Lee bien la operación y responde.');
    window.setTimeout(() => answerRef.current?.focus(), 0);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if ((status !== 'playing' && status !== 'exam-playing') || answer.trim() === '') return;
    const correct = Number(answer) === question.answer;

    if (status === 'exam-playing') {
      const nextCorrect = examCorrect + (correct ? 1 : 0);
      setExamCorrect(nextCorrect);
      if (examIndex + 1 >= EXAM_TOTAL) {
        setExamScore(Math.max(1, Math.round((nextCorrect / EXAM_TOTAL) * 100)));
        setStatus('exam-finished');
        setFeedback(correct ? '¡Última respuesta correcta!' : `La respuesta era ${question.answer}.`);
        return;
      }
      setExamIndex((value) => value + 1);
      setQuestion(examQuestions[examIndex + 1]);
      setAnswer('');
      setFeedback(correct ? '¡Correcta! Sigue así.' : `Era ${question.answer}. Continúa con la siguiente.`);
      answerRef.current?.focus();
      return;
    }

    const nextStreak = correct ? streak + 1 : 0;
    const nextScore = correct ? score + 10 + Math.min(streak, 5) * 2 : Math.max(0, score - 2);
    setScore(nextScore);
    scoreRef.current = nextScore;
    setStreak(nextStreak);
    setFeedback(correct ? '¡Correcto!' : `Era ${question.answer}`);
    setQuestion(makeQuestion(operation, table));
    setAnswer('');
    answerRef.current?.focus();
  };

  const returnToSprint = () => {
    setMode('sprint');
    setStatus('start');
    setFeedback('Elige una tabla y empieza el sprint.');
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isExam = mode === 'exam';
  const examProgress = Math.min(100, ((examIndex + (status === 'exam-finished' ? 1 : 0)) / EXAM_TOTAL) * 100);

  return (
    <section className="pideya-times-tables" aria-label="Times Tables Sprint">
      <div className="pideya-times-tables__card">
        <div className="pideya-times-tables__header">
          <div>
            <span className="pideya-times-tables__eyebrow">PideYa Play</span>
            <h2>Times Tables Sprint</h2>
          </div>
          <div className={`pideya-times-tables__timer${isExam ? ' is-exam' : ''}`}>
            {isExam ? <><strong>{status === 'exam-playing' ? `${examIndex + 1}/${EXAM_TOTAL}` : EXAM_TOTAL}</strong><small>preguntas</small></> : `${timeLeft}s`}
          </div>
        </div>

        {status === 'start' && (
          <>
            <p>Elige una operación y responde durante 60 segundos.</p>
            <div className="pideya-times-tables__operations" role="group" aria-label="Tipo de operación">
              {(['multiply', 'add', 'subtract', 'divide'] as Operation[]).map((value) => (
                <button key={value} type="button" className={operation === value ? 'is-selected' : ''} onClick={() => setOperation(value)}>
                  <b>{OPERATION_SYMBOLS[value]}</b> {OPERATION_LABELS[value]}
                </button>
              ))}
            </div>
            {operation === 'multiply' ? (
              <div className="pideya-times-tables__tables" aria-label="Tabla de multiplicar">
                {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((value) => (
                  <button key={value} type="button" className={table === value ? 'is-selected' : ''} onClick={() => setTable(value)}>×{value}</button>
                ))}
                <button type="button" className={table === 'mixed' ? 'is-selected' : ''} onClick={() => setTable('mixed')}>Mixta</button>
              </div>
            ) : <p className="pideya-times-tables__hint">Ejercicios enteros de {OPERATION_LABELS[operation].toLowerCase()}.</p>}
            <div className="pideya-times-tables__start-actions">
              <button type="button" className="pideya-times-tables__primary" onClick={() => startGame()}><Play /> Empezar</button>
              <button type="button" className="pideya-times-tables__secondary" onClick={openExam}><ClipboardCheck /> Exámen</button>
            </div>
          </>
        )}

        {status === 'exam-setup' && (
          <div className="pideya-times-tables__exam-setup">
            <span className="pideya-times-tables__exam-kicker">40 preguntas mixtas</span>
            <h3>Elige la dificultad</h3>
            <p>Resolverás 10 preguntas de cada operación y recibirás una nota del 1 al 100.</p>
            <div className="pideya-times-tables__difficulties" role="group" aria-label="Dificultad del examen">
              {(Object.keys(EXAM_DIFFICULTIES) as ExamDifficulty[]).map((value) => (
                <button key={value} type="button" className={examDifficulty === value ? 'is-selected' : ''} onClick={() => setExamDifficulty(value)}>
                  <strong>{EXAM_DIFFICULTIES[value].label}</strong>
                  <small>{EXAM_DIFFICULTIES[value].description}</small>
                </button>
              ))}
            </div>
            <button type="button" className="pideya-times-tables__primary" onClick={() => startExam()}><ClipboardCheck /> Comenzar exámen</button>
            <button type="button" className="pideya-times-tables__back" onClick={returnToSprint}>Volver al sprint</button>
          </div>
        )}

        {(status === 'playing' || status === 'exam-playing') && (
          <>
            {status === 'exam-playing' && (
              <div className="pideya-times-tables__exam-progress" aria-label={`Pregunta ${examIndex + 1} de ${EXAM_TOTAL}`}>
                <div><span>Pregunta {examIndex + 1} de {EXAM_TOTAL}</span><span>{EXAM_DIFFICULTIES[examDifficulty].label}</span></div>
                <span className="pideya-times-tables__exam-progress-bar"><i style={{ width: `${examProgress}%` }} /></span>
              </div>
            )}
            <div className="pideya-times-tables__question"><span>{question.a}</span><b>{OPERATION_SYMBOLS[question.operation]}</b><span>{question.b}</span><b>=</b><span>?</span></div>
            <form onSubmit={submit} className="pideya-times-tables__form">
              <input ref={answerRef} value={answer} onChange={(event) => setAnswer(event.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" autoComplete="off" aria-label="Respuesta" />
              <button type="submit">Comprobar</button>
            </form>
            {status === 'exam-playing' ? (
              <p className="pideya-times-tables__exam-hint">Aciertos: {examCorrect} · Sin límite de tiempo</p>
            ) : (
              <div className="pideya-times-tables__stats"><span>Puntos <b>{score}</b></span><span>Racha <b>{streak}</b></span></div>
            )}
            <p className="pideya-times-tables__feedback">{feedback}</p>
          </>
        )}

        {status === 'finished' && (
          <div className="pideya-times-tables__finished">
            <Trophy /><h3>¡Buen sprint!</h3><p>Has conseguido <strong>{score}</strong> puntos.</p>
            <button type="button" className="pideya-times-tables__primary" onClick={() => startGame()}><RotateCcw /> Volver a jugar</button>
            {saving && <small>Guardando puntuación…</small>}
          </div>
        )}

        {status === 'exam-finished' && (
          <div className="pideya-times-tables__finished pideya-times-tables__exam-finished">
            <Trophy /><span className="pideya-times-tables__exam-result-label">Nota final</span><strong className="pideya-times-tables__exam-score">{examScore}/100</strong>
            <p>{examCorrect} aciertos de {EXAM_TOTAL} preguntas en dificultad {EXAM_DIFFICULTIES[examDifficulty].label}.</p>
            <div className="pideya-times-tables__start-actions">
              <button type="button" className="pideya-times-tables__primary" onClick={() => startExam()}><RotateCcw /> Repetir exámen</button>
              <button type="button" className="pideya-times-tables__secondary" onClick={returnToSprint}>Volver al sprint</button>
            </div>
          </div>
        )}

        <div className="pideya-times-tables__bottom">
          <span>Récord: {bestScore}</span>
          <span>{isExam ? `Exámen: ${EXAM_DIFFICULTIES[examDifficulty].label}` : operation === 'multiply' ? `Tabla: ${table === 'mixed' ? 'mixta' : `×${table}`}` : `Operación: ${OPERATION_LABELS[operation]}`}</span>
        </div>
      </div>
    </section>
  );
}
