'use client';

import { formatNumber } from '@/shared/lib';
import { useState } from 'react';
import type { QuizSlideData } from '../model/slide-types';
import { ThoughtDecoration } from './SlideDecorations';

export interface QuizSlideProps {
    slideIndex: number;
    quiz: QuizSlideData;
    chosenIndex: number | undefined;
    onAnswer: (slideIndex: number, choiceIndex: number, correct: boolean) => void;
}

export function QuizSlide({ slideIndex, quiz, chosenIndex, onAnswer }: QuizSlideProps) {
    const [blinkIndex, setBlinkIndex] = useState<number | null>(null);
    const answered = chosenIndex !== undefined;
    const winner = quiz.options.find((row) => row.count === quiz.topCount) ?? quiz.options[0];
    const scoreWord = quiz.topCount === 1 ? 'score' : 'scores';

    let feedback = 'Take your time. The story waits for you.';
    if (answered) {
        const isCorrect = quiz.options[chosenIndex]?.count === quiz.topCount;
        const prefix = isCorrect ? 'You got it! ' : 'Good guess! ';
        const middle = quiz.tied
            ? 'There’s a tie for first. '
            : `${winner?.name ?? ''} is your top ${quiz.kind}. `;
        feedback = `${prefix}${middle}${formatNumber(quiz.topCount)} ${scoreWord} in your 2026 selection.`;
    }

    return (
        <>
            <ThoughtDecoration />
            <p className="story-quiz-prompt">
                Who appears most in your 2026 score selection?
                {quiz.tied ? ' There’s a tie - any first-place answer counts.' : ''}
            </p>
            <div className="story-quiz-options">
                {quiz.options.map((option, i) => {
                    const isTop = option.count === quiz.topCount;
                    const classes: string[] = [];
                    if (answered) classes.push(isTop ? 'quiz-correct' : 'quiz-wrong');
                    if (blinkIndex === i) classes.push('quiz-selected-blink');
                    return (
                        <button
                            key={option.name}
                            type="button"
                            data-quiz-choice={i}
                            className={classes.join(' ') || undefined}
                            disabled={answered}
                            aria-pressed={answered && i === chosenIndex}
                            onClick={() => {
                                if (answered) return;
                                setBlinkIndex(i);
                                onAnswer(slideIndex, i, isTop);
                            }}
                        >
                            <span>{String.fromCharCode(65 + i)}</span>
                            <b>{option.name}</b>
                        </button>
                    );
                })}
            </div>
            <p className="story-quiz-feedback" role="status" aria-live="polite">
                {feedback}
            </p>
        </>
    );
}
