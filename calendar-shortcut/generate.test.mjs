import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build, propertyList, name, environment, calendar, anchor, marker, relay } from './generate.mjs';

function simulate(input, initial, { claim = 'running', interruptAfter, dropWrites } = {}) {
  const events = structuredClone(initial);
  const requests = [];
  const values = new Map();
  const variables = new Map();
  const repeats = [];
  const actions = build().WFWorkflowActions;
  let mutationCount = 0;

  function reference(value) {
    if (value.Type === 'ExtensionInput') return input;
    if (value.Type === 'ActionOutput') return values.get(value.OutputUUID);
    if (value.Type === 'Variable') {
      return value.VariableName === 'Repeat Item' ? repeats.at(-1) : variables.get(value.VariableName);
    }
    throw new Error('Unsupported variable ' + JSON.stringify(value));
  }

  function resolve(value) {
    switch (value?.WFSerializationType) {
      case 'WFTextTokenAttachment': return reference(value.Value);
      case 'WFTextTokenString': {
        const { String: string, attachmentsByRange } = value.Value;
        const data = reference(Object.values(attachmentsByRange)[0]);
        if (string === '\uFFFC') return data ?? '';
        return string.replace('\uFFFC', data ?? '');
      }
      default: return value;
    }
  }

  function mutate(action) {
    if (!dropWrites) action();
    if (++mutationCount === interruptAfter) throw new Error('Interrupted');
  }

  const eventFields = {
    Calendar: 'calendar', Title: 'title', Notes: 'notes', 'Is All Day': 'allDay',
    'Has Alarms': 'alarms', 'Start Date': 'start', 'End Date': 'end'
  };
  const length = value => Array.isArray(value) ? value.length : value == null ? 0 : 1;

  function perform(from, to) {
    for (let i = from; i < to; i++) {
      const { WFWorkflowActionIdentifier, WFWorkflowActionParameters: p } = actions[i];
      const action = WFWorkflowActionIdentifier.split('.').slice(3).join('.');
      const input = resolve(p.WFInput);
      let result;
      switch (action) {
        case 'conditional':
        case 'repeat.each': {
          const boundary = mode => actions.findIndex((candidate, index) => index > i &&
            candidate.WFWorkflowActionParameters.GroupingIdentifier === p.GroupingIdentifier &&
            candidate.WFWorkflowActionParameters.WFControlFlowMode === mode);
          const end = boundary(2);
          const otherwise = boundary(1);
          assert.ok(end > i);
          if (action === 'repeat.each') {
            for (const item of input ?? []) {
              repeats.push(item);
              perform(i + 1, end);
              repeats.pop();
            }
          } else {
            const value = resolve(input.Variable);
            const target = p.WFNumberValue ?? resolve(p.WFConditionalActionString);
            const present = value !== undefined && value !== '' && (!Array.isArray(value) || value.length > 0);
            const condition = {
              4: value === target, 5: value !== target, 99: value?.includes?.(target),
              100: present, 101: !present
            }[p.WFCondition];
            if (condition) perform(i + 1, otherwise < 0 ? end : otherwise);
            else if (otherwise >= 0) perform(otherwise + 1, end);
          }
          i = end;
          break;
        }
        case 'comment':
        case 'nothing': break;
        case 'detect.dictionary': result = input; break;
        case 'gettext': result = resolve(p.WFTextActionText); break;
        case 'getvalueforkey':
          result = p.WFGetDictionaryValueType === 'All Keys' ? Object.keys(input) : input[p.WFDictionaryKey];
          break;
        case 'count': result = length(resolve(p.Input)); break;
        case 'setvariable': variables.set(p.WFVariableName, input); break;
        case 'number': result = p.WFNumberActionNumber; break;
        case 'date': result = new Date(resolve(p.WFDateActionDate).replace(' ', 'T') + ':00Z').toISOString().slice(0, 10); break;
        case 'format.date': result = resolve(p.WFDate); break;
        case 'adjustdate': result = new Date(Date.parse(resolve(p.WFDate)) + 86400000).toISOString().slice(0, 10); break;
        case 'downloadurl': {
          const body = Object.fromEntries(p.WFJSONValues.Value.WFDictionaryFieldValueItems.map(item =>
            [item.WFKey, resolve(item.WFValue)]));
          requests.push({ url: p.WFURL, body });
          result = { state: p.WFURL.endsWith('/claim') ? claim : body.result };
          break;
        }
        case 'filter.calendarevents': {
          const filters = p.WFContentItemFilter.Value.WFActionParameterFilterTemplates;
          result = events.filter(event => filters.every(filter =>
            event[eventFields[filter.Property]] === (filter.String ?? resolve(filter.VariableOverrides.stringValue))));
          break;
        }
        case 'getitemfromlist': result = input[0]; break;
        case 'properties.calendarevents': result = input[eventFields[p.WFContentItemPropertyName]]; break;
        case 'text.match': {
          const pattern = resolve(p.WFMatchTextPattern).replace(/^\\A/, '^').replace(/\\z$/, '$(?![\\s\\S])');
          const notes = resolve(p.text);
          result = new RegExp(pattern).test(notes) ? notes : '';
          break;
        }
        case 'setters.calendarevents':
          mutate(() => { input.title = resolve(p.WFCalendarEventContentItemTitle); });
          break;
        case 'removeevents':
          mutate(() => events.splice(events.indexOf(resolve(p.WFInputEvents)), 1));
          break;
        case 'addnewevent':
          result = {
            calendar: resolve(p.WFCalendarItemCalendar), title: resolve(p.WFCalendarItemTitle),
            start: resolve(p.WFCalendarItemStartDate), end: resolve(p.WFCalendarItemEndDate),
            allDay: Number(p.WFCalendarItemAllDay), alarms: Number(p.WFAlertTime !== 'None'),
            notes: resolve(p.WFCalendarItemNotes)
          };
          mutate(() => events.push(result));
          break;
        case 'exit': throw new Error('Stopped');
        default: throw new Error('Unexpected action ' + action);
      }
      values.set(p.UUID, result);
    }
  }
  try {
    perform(0, actions.length);
  } catch (error) {
    if (!['Stopped', 'Interrupted'].includes(error.message)) throw error;
  }
  return { events, requests, mutationCount };
}

const fixture = {
  environment, id: 'synthetic-request', token: 'synthetic-submission',
  days: Array.from({ length: 14 }, (_, index) => ({
    date: new Date(Date.UTC(2026, 11, 30 + index)).toISOString().slice(0, 10),
    code: ['A/L', 'SHIFT', ''][index] ?? ''
  }))
};
const binding = { calendar, title: anchor, notes: anchor };
const original = {
  calendar, title: 'OLD', notes: marker + fixture.days[0].date,
  start: fixture.days[0].date, end: fixture.days[1].date, allDay: 1, alarms: 0
};

test('emitted actions are deterministic, use fixed TEST destinations and expose only receipt fields', () => {
  const workflow = build();
  assert.equal(workflow.WFWorkflowName, name);
  assert.equal(propertyList(workflow), propertyList(build()));
  const actions = workflow.WFWorkflowActions;
  assert.equal(new Set(actions.map(a => a.WFWorkflowActionParameters.UUID)).size, actions.length);
  for (const action of actions.filter(a => a.WFWorkflowActionIdentifier.endsWith('.downloadurl'))) {
    const p = action.WFWorkflowActionParameters;
    assert.ok([relay + '/claim', relay + '/finish'].includes(p.WFURL));
    assert.equal(p.WFHTTPMethod, 'POST');
    assert.deepEqual(p.WFJSONValues.Value.WFDictionaryFieldValueItems.map(i => i.WFKey),
      p.WFURL.endsWith('/claim') ? ['id', 'token'] : ['id', 'token', 'result']);
  }
});

test('amend, create, delete and deduplicate without touching unrelated events', () => {
  const unrelated = [{ ...original, calendar: 'ShiftMate' }, { ...original, notes: 'Personal' }];
  const cleared = { ...original, notes: marker + fixture.days[2].date };
  const first = simulate(fixture, [binding, original, original, cleared, ...unrelated]);
  assert.equal(first.mutationCount, 4);
  assert.equal(first.events.length, 5);
  assert.deepEqual(first.events.slice(2, 4), unrelated);
  assert.equal(first.events[1].title, 'A/L');
  assert.equal(first.events.at(-1).title, 'SHIFT');
  assert.equal(first.requests.at(-1).body.result, 'verified');
  const repeated = simulate(fixture, first.events);
  assert.equal(repeated.mutationCount, 0);
  assert.equal(repeated.requests.at(-1).body.result, 'verified');
});

test('interrupted runs converge and failed verification never submits success', () => {
  const interrupted = simulate(fixture, [binding, original], { interruptAfter: 1 });
  assert.equal(interrupted.requests.length, 1);
  assert.equal(simulate(fixture, interrupted.events).requests.at(-1).body.result, 'verified');
  assert.equal(simulate(fixture, [binding], { dropWrites: true }).requests.at(-1).body.result, 'failed');
  assert.equal(simulate(fixture, []).mutationCount, 0);
  assert.equal(simulate(fixture, [binding, binding]).mutationCount, 0);
  assert.equal(simulate(fixture, [binding], { claim: 'waiting' }).mutationCount, 0);
  const missingCode = structuredClone(fixture);
  delete missingCode.days[0].code;
  assert.equal(simulate(missingCode, [binding, original]).requests.length, 0);
});
