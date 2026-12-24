// The questions, one at a time. Its choices are real radios and checkboxes in a form with a submit button: that is what
// the keyboard, a screen reader and the pi-vim plugin (its `request` keys) know how to use, so none of them needs
// anything of its own here.

import {
	Button,
	Checkbox,
	Chip,
	Field,
	Fieldset,
	Form,
	Input,
	Notice,
	Radio,
	SelectionControlAndLabel,
	Stack,
	Text,
	TextArea,
} from "@earendil-works/elanor-react";
import type { RequestId, Static } from "@earendil-works/pi-roam/v1";
import { type RequestFormProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useId, useRef, useState } from "react";
import type { Answers, Ask } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./questions.module.css";
import {
	type Answer,
	answers,
	NOTHING,
	type Option,
	optionsOf,
	type Question,
	takesOther,
	wordsOf,
} from "./questions.ts";

type Props = RequestFormProps<Static<typeof Ask.input>, Static<typeof Answers>>;
type Draft = { readonly step: number; readonly given: readonly Answer[] };

/** What was picked so far, by request: it outlives a look at another session. Gone with the page, or once sent. */
const drafts = new Map<RequestId, Draft>();
/** The value of "Something else" among the options': no label, as those are never empty. */
const OTHER = "";

export function QuestionsForm({
	request,
	input,
	status,
	mine,
	canAnswer,
	refreshing,
	pending,
	failed,
	answer,
	decline,
}: Props) {
	const { t } = useMessages(messages);
	const { questions } = input;
	const [draft, setDraft] = useState<Draft>(() => drafts.get(request) ?? { step: 0, given: [] });
	const root = useRef<HTMLDivElement>(null);
	/** Set by a step taken, so that only that moves the keyboard: a card that appears never does. */
	const stepped = useRef(false);
	const { step, given } = draft;
	useEffect(() => {
		if (!stepped.current) return;
		stepped.current = false;
		focusFirst(root.current, step);
	}, [step]);

	if (status !== "open") {
		drafts.delete(request);
		return mine ? <Told questions={questions} given={mine.answers} /> : null;
	}
	const question = questions[step];
	if (question === undefined || (!canAnswer && !refreshing)) return null;

	const now = given[step] ?? NOTHING;
	const keep = (next: Draft) => {
		drafts.set(request, next);
		setDraft(next);
	};
	const change = (next: Answer) =>
		keep({ step, given: questions.map((_, at) => (at === step ? next : (given[at] ?? NOTHING))) });
	const go = (to: number) => {
		stepped.current = true;
		keep({ step: to, given });
	};
	const last = step === questions.length - 1;
	const started = now.picked.length > 0 || now.text !== undefined;
	const submit = () => {
		if (pending) return;
		if (!answers(question, now)) {
			// "Something else" without its words yet.
			root.current?.querySelector<HTMLElement>("[data-ask-own]")?.focus();
			return;
		}
		if (!last) go(step + 1);
		else if (canAnswer)
			void answer({
				answers: given.map(({ picked, text }) => ({
					picked: [...picked],
					...(text === undefined ? {} : { text: text.trim() }),
				})),
			});
	};
	return (
		<Form onFormSubmit={submit}>
			<Stack align="stretch" gap="medium" ref={root}>
				{step > 0 && <Told questions={questions.slice(0, step)} given={given} />}
				{(questions.length > 1 || question.detail !== undefined) && (
					<Stack align="stretch" gap="xSmall">
						{questions.length > 1 && (
							<Text className={styles.quiet} data-ask-step={step + 1}>
								{t("step", step + 1, questions.length)}
							</Text>
						)}
						{questions.length > 1 && <Text className={styles.question}>{question.question}</Text>}
						{question.detail !== undefined && <Text className={styles.quiet}>{question.detail}</Text>}
					</Stack>
				)}
				<Choices change={change} key={step} now={now} pending={pending} question={question} submit={submit} />
				{failed && (
					<Notice.Root live={false} semantic="negative">
						<Notice.Icon />
						<Notice.Title role="alert">{t("failed")}</Notice.Title>
					</Notice.Root>
				)}
				<Stack align="center" direction="row" gap="auto" wrap="wrap">
					<Button
						disabled={pending || !canAnswer}
						hierarchy="tertiary"
						onClick={() => void decline()}
						type="button"
					>
						{t("inChat")}
					</Button>
					<Stack align="center" direction="row" gap="small">
						{step > 0 && (
							<Button disabled={pending} hierarchy="secondary" onClick={() => go(step - 1)} type="button">
								{t("back")}
							</Button>
						)}
						<Button disabled={!started} pending={pending} type="submit">
							{t(pending ? "sending" : last ? "send" : "next")}
						</Button>
					</Stack>
				</Stack>
			</Stack>
		</Form>
	);
}

/** The keyboard onto a step's picked choice, else its first: the field of a written one. */
function focusFirst(root: HTMLElement | null, step: number): void {
	const all = [...(root?.querySelectorAll<HTMLElement>(`[data-ask-choice], [data-ask-own]`) ?? [])];
	const to = all.find((each) => each.getAttribute("aria-checked") === "true") ?? all[0];
	to?.focus({ preventScroll: true });
	(root?.querySelector(`[data-ask-step="${step + 1}"]`) ?? to)?.scrollIntoView({ block: "nearest" });
	to?.scrollIntoView({ block: "nearest" });
}

function Choices({
	question,
	now,
	change,
	submit,
	pending,
}: {
	readonly question: Question;
	readonly now: Answer;
	readonly change: (next: Answer) => void;
	readonly submit: () => void;
	readonly pending: boolean;
}) {
	const { t } = useMessages(messages);
	const hint = useId();
	if (question.kind === "text")
		return (
			<Field.Root>
				<TextArea
					aria-label={question.question}
					data-ask-own=""
					disabled={pending}
					maxLength={10_000}
					onKeyDown={(event) => {
						if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
						event.preventDefault();
						submit();
					}}
					onValueChange={(text) => change(text.trim() === "" ? NOTHING : { picked: [], text })}
					placeholder={t("answer")}
					rows={3}
					value={now.text ?? ""}
				/>
			</Field.Root>
		);
	const options = optionsOf(question);
	const plain = question.kind === "confirm" && (question.options ?? []).length === 0;
	const name = (option: Option) => (plain ? t(option.label === "Yes" ? "yes" : "no") : option.label);
	const own =
		now.text === undefined ? null : (
			<Field.Root className={styles.own}>
				<Input
					aria-label={t("otherField")}
					data-ask-own=""
					disabled={pending}
					maxLength={10_000}
					onValueChange={(text) => change({ ...now, text })}
					placeholder={t("otherField")}
					value={now.text}
				/>
			</Field.Root>
		);
	if (question.kind === "many")
		return (
			<Fieldset.Root aria-describedby={hint} aria-label={question.question} disabled={pending}>
				<Stack align="stretch" gap="small">
					<Text className={styles.quiet} id={hint}>
						{t("several")}
					</Text>
					{options.map((option) => (
						<SelectionControlAndLabel
							control={
								<Checkbox.Root
									checked={now.picked.includes(option.label)}
									data-ask-choice={option.label}
									onCheckedChange={(on) =>
										// In the options' order, whatever the order they were picked in.
										change({
											...now,
											picked: options
												.map(({ label }) => label)
												.filter((label) => (label === option.label ? on : now.picked.includes(label))),
										})
									}
								>
									<Checkbox.Indicator />
								</Checkbox.Root>
							}
							key={option.label}
						>
							<OptionWords name={name(option)} option={option} />
						</SelectionControlAndLabel>
					))}
					<SelectionControlAndLabel
						control={
							<Checkbox.Root
								checked={now.text !== undefined}
								data-ask-choice={OTHER}
								onCheckedChange={(on) => change(on ? { ...now, text: "" } : { picked: now.picked })}
							>
								<Checkbox.Indicator />
							</Checkbox.Root>
						}
					>
						{t("other")}
					</SelectionControlAndLabel>
					{own}
				</Stack>
			</Fieldset.Root>
		);
	return (
		<Stack align="stretch" gap="small">
			<Fieldset.Root
				disabled={pending}
				render={
					<Radio.Group
						aria-label={question.question}
						onValueChange={(value) =>
							change(value === OTHER ? { picked: [], text: "" } : { picked: [String(value)] })
						}
						value={now.text !== undefined ? OTHER : (now.picked[0] ?? null)}
					/>
				}
			>
				<Stack align="stretch" gap="small">
					{options.map((option) => (
						<SelectionControlAndLabel
							control={
								<Radio.Root data-ask-choice={option.label} value={option.label}>
									<Radio.Indicator />
								</Radio.Root>
							}
							key={option.label}
						>
							<OptionWords name={name(option)} option={option} />
						</SelectionControlAndLabel>
					))}
					{takesOther(question) && (
						<SelectionControlAndLabel
							control={
								<Radio.Root data-ask-choice={OTHER} value={OTHER}>
									<Radio.Indicator />
								</Radio.Root>
							}
						>
							{t("other")}
						</SelectionControlAndLabel>
					)}
				</Stack>
			</Fieldset.Root>
			{own}
		</Stack>
	);
}

function OptionWords({ option, name }: { readonly option: Option; readonly name: string }) {
	const { t } = useMessages(messages);
	return (
		<span className={styles.option}>
			<span className={styles.name}>
				{name}
				{option.recommended === true && (
					<Chip.Root density="compact" semantic="positive" variant="soft">
						<Chip.Label>{t("recommended")}</Chip.Label>
					</Chip.Root>
				)}
			</span>
			{option.description !== undefined && <span className={styles.quiet}>{option.description}</span>}
		</span>
	);
}

/** Questions with what was answered: those before this one, or all once sent. */
function Told({ questions, given }: { readonly questions: readonly Question[]; readonly given: readonly Answer[] }) {
	return (
		<dl className={styles.told} data-ask-told="">
			{questions.map((question, at) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the questions of a request never change or move.
				<div key={at}>
					<dt className={styles.quiet}>{question.question}</dt>
					<dd>{wordsOf(given[at] ?? NOTHING)}</dd>
				</div>
			))}
		</dl>
	);
}
