import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPortfolioConfig } from '../config/portfolio.config.ts';
import { boltPoints, INTERVIEW_MOODS, interviewPose, TALK_CHARS_PER_SECOND } from './interview.ts';
import { restoreDraft, serializeDraft, usePortfolioStore } from './store.ts';

const pose = defaultPortfolioConfig.poses.glasses;

test('Interview: a reaction never moves the hands that hold the phone and the deck', () => {
  for (const mood of Object.values(INTERVIEW_MOODS)) {
    for (const bone of Object.keys(mood.bones)) assert.match(bone, /^(spine\d|neck|head|shoulder[LR])$/);
  }
});

test('Interview: he stops nodding once the answer is written out, and keeps what the mood holds', () => {
  const length = 100;
  const after = length / TALK_CHARS_PER_SECOND + 3;
  const a = interviewPose(pose, 'wince', after, length);
  const b = interviewPose(pose, 'wince', after + 0.37, length);
  assert.deepEqual(a.head, b.head);
  const { bones, hold } = INTERVIEW_MOODS.wince;
  assert.ok(Math.abs(a.head[1] - (pose.head[1] + bones.head[1] * hold)) < 1e-6);
});

test('Interview: the balloon tail points up at his head, and is left out when it has no room', () => {
  assert.ok(boltPoints({ x: 400, y: 200 }, { x: 500, y: 560 }, 110));
  assert.equal(boltPoints({ x: 400, y: 540 }, { x: 500, y: 560 }, 110), null);
});

test('Interview: every visit starts at the questions, and stepping past the last returns to them', () => {
  const { selectHotspot, askQuestion } = usePortfolioStore.getState();
  selectHotspot('glasses');
  askQuestion(2);
  assert.equal(usePortfolioStore.getState().interviewQuestion, 2);
  askQuestion(defaultPortfolioConfig.dialogue.length);
  assert.equal(usePortfolioStore.getState().interviewQuestion, null);
  askQuestion(1);
  selectHotspot('hand');
  assert.equal(usePortfolioStore.getState().interviewQuestion, null);
  usePortfolioStore.setState({ activeHotspot: null, transitionState: 'idle' });
});

test('Interview: a draft from before it gets the new questions, an edited one keeps its own', () => {
  const old = { ...defaultPortfolioConfig, dialogue: [{ id: 'intro', shortTopic: 'Who?', question: 'Who?', title: 'Hi', reply: 'r', highlight: 'h', ctaLabel: 'c', ctaHotspot: 'hand' }] };
  assert.deepEqual(restoreDraft(JSON.stringify(old))?.dialogue, defaultPortfolioConfig.dialogue);
  const dialogue = [{ ...defaultPortfolioConfig.dialogue[0], question: 'Mine?' }];
  assert.deepEqual(restoreDraft(serializeDraft({ ...defaultPortfolioConfig, dialogue }))?.dialogue, dialogue);
});
