import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const name = 'ShiftMate TEST Calendar Sync';
export const environment = 'shiftmate-test-v1';
export const calendar = 'ShiftMate TEST';
export const anchor = 'ShiftMate TEST calendar binding v1';
export const marker = 'ShiftMate TEST managed v1:';
export const relay = 'https://shiftmate-test-calendar-receipts.lukedvaz.workers.dev';

const equal = 4;
const unequal = 5;
const contains = 99;
const hasValue = 100;
const empty = 101;
const attachment = value => ({ WFSerializationType: 'WFTextTokenAttachment', Value: value });
const variable = VariableName => attachment({ Type: 'Variable', VariableName });
const output = OutputUUID => attachment({ Type: 'ActionOutput', OutputUUID });
const shortcutInput = attachment({ Type: 'ExtensionInput' });
const token = (prefix, reference, suffix = '') => ({
  WFSerializationType: 'WFTextTokenString',
  Value: {
    String: prefix + '\uFFFC' + suffix,
    attachmentsByRange: { ['{' + prefix.length + ', 1}']: reference.Value }
  }
});

function textValue(value) {
  return typeof value === 'string' ? value : token('', value);
}

function fields(values) {
  return {
    WFSerializationType: 'WFDictionaryFieldValue',
    Value: {
      WFDictionaryFieldValueItems: Object.entries(values).map(([WFKey, value]) => ({
        WFItemType: 0, WFKey, WFValue: textValue(value)
      }))
    }
  };
}

function filter(Property, value) {
  return {
    Property, Operator: equal, Unit: 4, Removable: true,
    ...(typeof value === 'string' ? { String: value, VariableOverrides: {} } :
      { VariableOverrides: { stringValue: textValue(value) } })
  };
}

export function build() {
  const actions = [];
  let sequence = 0;
  const uuid = () => createHash('sha256').update(name + ':' + sequence++).digest('hex')
    .slice(0, 32).replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5').toUpperCase();
  function add(action, params = {}) {
    const UUID = uuid();
    actions.push({
      WFWorkflowActionIdentifier: 'is.workflow.actions.' + action,
      WFWorkflowActionParameters: { ...params, UUID }
    });
    return output(UUID);
  }

  const comment = WFCommentActionText => add('comment', { WFCommentActionText });
  const get = (WFInput, WFDictionaryKey) => add('getvalueforkey', {
    WFInput, WFDictionaryKey, WFGetDictionaryValueType: 'Value'
  });
  const keys = WFInput => add('getvalueforkey', { WFInput, WFGetDictionaryValueType: 'All Keys' });
  const dict = WFInput => add('detect.dictionary', { WFInput });
  const count = Input => add('count', { Input, WFCountType: 'Items' });
  const set = (WFVariableName, WFInput) => add('setvariable', { WFVariableName, WFInput });
  const property = (WFInput, WFContentItemPropertyName) => add('properties.calendarevents', {
    WFInput, WFContentItemPropertyName
  });
  const describe = WFTextActionText => add('gettext', { WFTextActionText });
  const formatDate = WFDate => add('format.date', {
    WFDate, WFDateFormatStyle: 'Custom', WFDateFormat: 'yyyy-MM-dd', WFTimeFormatStyle: 'None'
  });
  const nextDay = WFDate => add('adjustdate', {
    WFDate, WFAdjustOperation: 'Add',
    WFDuration: { WFSerializationType: 'WFQuantityFieldValue', Value: { Magnitude: 1, Unit: 'days' } }
  });

  function conditional(input, condition, target, yes, no) {
    const GroupingIdentifier = uuid();
    add('conditional', {
      GroupingIdentifier, WFControlFlowMode: 0, WFCondition: condition,
      WFInput: { Type: 'Variable', Variable: input },
      ...(target === undefined ? {} : typeof target === 'number' ? { WFNumberValue: target } :
        { WFConditionalActionString: textValue(target) })
    });
    yes();
    if (no) {
      add('conditional', { GroupingIdentifier, WFControlFlowMode: 1 });
      no();
    }
    add('conditional', { GroupingIdentifier, WFControlFlowMode: 2 });
  }

  function each(WFInput, body) {
    const GroupingIdentifier = uuid();
    add('repeat.each', { GroupingIdentifier, WFControlFlowMode: 0, WFInput });
    body(variable('Repeat Item'));
    add('repeat.each', { GroupingIdentifier, WFControlFlowMode: 2 });
  }

  function require(input, condition, value, failure) {
    conditional(input, condition, value, () => {}, failure);
  }

  function post(path, body) {
    return add('downloadurl', {
      WFURL: relay + path, WFHTTPMethod: 'POST', WFHTTPBodyType: 'JSON',
      WFJSONValues: fields(body)
    });
  }

  function find(notes) {
    return add('filter.calendarevents', {
      WFContentItemLimitEnabled: false,
      WFContentItemFilter: {
        WFSerializationType: 'WFContentPredicateTableTemplate',
        Value: {
          WFActionParameterFilterPrefix: 1, WFContentPredicateBoundedDate: false,
          WFActionParameterFilterTemplates: [filter('Calendar', calendar), filter('Notes', notes)]
        }
      }
    });
  }

  const stop = () => add('exit');
  function reject(message) {
    comment(message);
    stop();
  }

  const rejected = () => reject('Invalid or incomplete ShiftMate TEST input.');
  comment('ShiftMate TEST only. Calendar and shift data stay on this device.');
  const request = dict(shortcutInput);
  require(get(request, 'environment'), equal, environment, rejected);
  const id = get(request, 'id');
  const credential = get(request, 'token');
  const days = get(request, 'days');
  require(id, hasValue, undefined, rejected);
  require(credential, hasValue, undefined, rejected);
  require(count(days), equal, 14, rejected);

  function slot(item) {
    const date = get(item, 'date');
    const code = get(item, 'code');
    const start = add('date', {
      WFDateActionMode: 'Specified Date', WFDateActionDate: token('', date, ' 00:00')
    });
    return { date, code, start, end: nextDay(start), notes: describe(token(marker, date)) };
  }

  comment('Validate every date and its place in the fortnight before claiming the run.');
  set('Expected Date', add('nothing'));
  each(days, item => {
    const slotKeys = keys(item);
    require(count(slotKeys), equal, 2, rejected);
    require(slotKeys, contains, 'code', rejected);
    const { date, start, end } = slot(item);
    require(date, hasValue, undefined, rejected);
    require(formatDate(start), equal, date, rejected);
    conditional(variable('Expected Date'), hasValue, undefined, () =>
      require(date, equal, variable('Expected Date'), rejected));
    set('Expected Date', formatDate(end));
  });

  const claim = dict(post('/claim', { id, token: credential }));
  require(get(claim, 'state'), equal, 'running', () => reject('No Calendar access without a successful TEST claim.'));
  const fail = () => {
    post('/finish', { id, token: credential, result: 'failed' });
    stop();
  };

  function guard(event, notes) {
    require(property(event, 'Calendar'), equal, calendar, fail);
    const pattern = typeof notes === 'string' ? '\\A' + notes + '\\z' : token('\\A', notes, '\\z');
    const matched = add('text.match', {
      WFMatchTextPattern: pattern, text: property(event, 'Notes'), WFMatchTextCaseSensitive: true
    });
    require(matched, hasValue, undefined, fail);
  }

  comment('Require a unique TEST calendar binding before writing. This event is never changed.');
  const candidates = find(anchor);
  require(count(candidates), equal, 1, fail);
  const binding = add('getitemfromlist', { WFInput: candidates, WFItemSpecifier: 'First Item' });
  guard(binding, anchor);
  require(property(binding, 'Title'), equal, anchor, fail);
  const selectedCalendar = property(binding, 'Calendar');

  comment('Reconcile each date and leave all unrelated events untouched.');
  each(days, item => {
    const { code, start, end, notes } = slot(item);
    const matches = find(notes);
    set('Kept Event', add('number', { WFNumberActionNumber: 0 }));
    each(matches, event => {
      guard(event, notes);
      conditional(code, empty, undefined, () => {
        add('removeevents', { WFInputEvents: event, WFCalendarIncludeFutureEvents: false });
      }, () => {
        conditional(variable('Kept Event'), equal, 0, () => {
          conditional(property(event, 'Title'), unequal, code, () => {
            add('setters.calendarevents', {
              WFInput: event, WFContentItemPropertyName: 'Title',
              WFCalendarEventContentItemTitle: textValue(code)
            });
          });
          set('Kept Event', add('number', { WFNumberActionNumber: 1 }));
        }, () => add('removeevents', { WFInputEvents: event, WFCalendarIncludeFutureEvents: false }));
      });
    });
    conditional(code, hasValue, undefined, () => {
      conditional(variable('Kept Event'), equal, 0, () => {
        const created = add('addnewevent', {
          WFCalendarItemTitle: textValue(code), WFCalendarItemCalendar: selectedCalendar,
          WFCalendarItemDates: true, WFCalendarItemStartDate: textValue(start), WFCalendarItemEndDate: textValue(end),
          WFCalendarItemAllDay: true, WFAlertTime: 'None', WFCalendarItemNotes: textValue(notes),
          WFShowWhenRun: false
        });
        guard(created, notes);
      });
    });
  });

  comment('Use independent Calendar read-back before sending verified.');
  each(days, item => {
    const { date, code, end, notes } = slot(item);
    const found = find(notes);
    const total = count(found);
    conditional(code, empty, undefined, () => require(total, equal, 0, fail), () => {
      require(total, equal, 1, fail);
      const event = add('getitemfromlist', { WFInput: found, WFItemSpecifier: 'First Item' });
      guard(event, notes);
      require(property(event, 'Title'), equal, code, fail);
      require(property(event, 'Is All Day'), equal, 1, fail);
      require(property(event, 'Has Alarms'), equal, 0, fail);
      require(formatDate(property(event, 'Start Date')), equal, date, fail);
      require(formatDate(property(event, 'End Date')), equal, formatDate(end), fail);
    });
  });
  post('/finish', { id, token: credential, result: 'verified' });

  return {
    WFWorkflowName: name,
    WFWorkflowActions: actions,
    WFWorkflowClientVersion: '2600',
    WFWorkflowMinimumClientVersion: 900,
    WFWorkflowMinimumClientVersionString: '900',
    WFWorkflowIcon: { WFWorkflowIconStartColor: 4282601983, WFWorkflowIconGlyphNumber: 59446 },
    WFWorkflowHasShortcutInputVariables: true,
    WFWorkflowInputContentItemClasses: ['WFStringContentItem'],
    WFWorkflowImportQuestions: [],
    WFWorkflowTypes: []
  };
}

function xml(value) {
  if (Array.isArray(value)) return '<array>' + value.map(xml).join('') + '</array>';
  if (typeof value === 'object') {
    return '<dict>' + Object.entries(value).map(([key, item]) =>
      '<key>' + escaped(key) + '</key>' + xml(item)).join('') + '</dict>';
  }
  if (typeof value === 'boolean') return value ? '<true/>' : '<false/>';
  if (Number.isSafeInteger(value)) return '<integer>' + value + '</integer>';
  if (typeof value === 'string') return '<string>' + escaped(value) + '</string>';
  throw new TypeError('Unsupported property list value');
}

function escaped(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function propertyList(workflow) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
    '<plist version="1.0">' + xml(workflow) + '</plist>\n';
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.argv[2]) throw new Error('Usage: node calendar-shortcut/generate.mjs OUTPUT_DIRECTORY');
  const outputDir = process.argv[2];
  const workflow = build();
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, name + '.unsigned.plist'), propertyList(workflow));
  writeFileSync(join(outputDir, name + '.review.json'), JSON.stringify(workflow, null, 2) + '\n');
}
