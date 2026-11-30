import type { AgentObjectSchema, AgentSchema } from '@axe/core/agent/agent-schema';
import type { AgentToolDefinition } from '@axe/core/agent/agent-tools';

/*
 * The tools for setting the table up in plain words: the turn order and the inventory's order,
 * alarms, votes and stamps. Kept in a file of their own, listed after the room-reading ones.
 */

function input(properties: Record<string, AgentSchema>, required: readonly string[] = []): AgentObjectSchema {
  return { type: 'object', properties, required, additionalProperties: false };
}

const TAB: AgentSchema = {
  type: 'string',
  description: 'The chat tab, by name or id. Leave out for the tab this seat has open.',
  minLength: 1,
};

export const TABLE_AGENT_TOOLS: readonly AgentToolDefinition[] = [
  {
    name: 'set_turn_order',
    title: 'Set the turn order',
    access: 'write',
    description:
      'Put the pieces in the turn order given, first to last, as after an initiative roll or once the table has agreed. ' +
      "The turn order follows the inventory's sort, so this writes a number into the sheet item the inventory sorts by " +
      '(key, or the one it sorts by now; 行動順 where it sorts by none), highest first, adding the item where a piece ' +
      'lacks it, and sorts the inventory by it, highest first. Pieces left out keep their values. Needs each sheet open.',
    input: input(
      {
        pieces: {
          type: 'array',
          description: 'The pieces, first to act first: ids, or names as this seat sees them.',
          items: { type: 'string', minLength: 1 },
          minItems: 1,
          maxItems: 60,
        },
        key: { type: 'string', description: 'The sheet item to write the order into.', minLength: 1, maxLength: 40 },
      },
      ['pieces']
    ),
  },
  {
    name: 'list_stamps',
    title: 'List the stamps',
    access: 'read',
    description: 'List the stamps that can be sent: the built-in ones and the room’s own stamp sets, by name and id.',
    input: input({
      name: {
        type: 'string',
        description: 'Only those whose name or the words they go by hold this, so 閃き finds ひらめいた!.',
        maxLength: 40,
      },
    }),
  },
  {
    name: 'send_stamp',
    title: 'Send a stamp',
    access: 'write',
    description:
      'Send a stamp into chat as a line of its own, as this seat. Name it by id or by name (see list_stamps).',
    input: input({ stamp: { type: 'string', minLength: 1 }, tab: TAB }, ['stamp']),
  },
  {
    name: 'list_layouts',
    title: 'List the layouts kept',
    access: 'read',
    description:
      "List the layouts of the room's panels this browser keeps, by name, with the panels each opens. " +
      'A layout says which panels stand where on a screen; offer_layout hands one round.',
    input: input({}),
  },
  {
    name: 'offer_layout',
    title: 'Hand a layout round',
    access: 'gm',
    description:
      'Hand a layout kept in this browser round the chat (see list_layouts), for each player to stand their panels as it ' +
      'lays them out with a press, rather than being told where to find each panel. Nothing changes on a screen ' +
      'until its reader presses it.',
    input: input({ name: { type: 'string', minLength: 1 }, tab: TAB }, ['name']),
  },
];
