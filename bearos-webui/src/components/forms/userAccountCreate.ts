/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-SEL
 */

import { embeddedEntries, resolveEmbedded } from '@/lib/embeddedSchema';
import type { FieldValues } from '@/components/forms/formLogic';
import type { Fields, Form, Schema } from '@/types/schema';

export function userAccountCreateForm(schema: Schema, fields: Fields, form: Form, external: boolean) {
  const credentials = fields.properties.credentials;
  if (credentials?.type.type !== 'objectList') return null;

  const password = { '@type': 'Password' };
  const credential = resolveEmbedded(schema, credentials.type.objectName, password);
  if (!credential?.fields?.properties.secret) return null;

  const entries = external ? [] : embeddedEntries(credential).filter(({ field }) => field.update !== 'serverSet');
  const passwordField = entries.find(({ formField }) => formField.name === 'secret')?.formField;
  const options = entries.filter(({ formField }) => formField.name !== 'secret').map(({ formField }) => formField);
  const properties = { ...fields.properties };
  delete properties.credentials;
  for (const { formField, field } of entries) properties[formField.name] = field;

  return {
    fields: { ...fields, properties },
    form: {
      ...form,
      sections: form.sections.map((section) => ({
        ...section,
        fields: section.fields.flatMap((field) => {
          if (field.name === 'credentials') return options;
          if (field.name === 'name' && passwordField) return [field, passwordField];
          return [field];
        }),
      })),
    },
    toPayloadData(data: FieldValues): FieldValues {
      if (external) return { ...data, credentials: undefined };
      const values = Object.fromEntries(entries.map(({ formField }) => [formField.name, data[formField.name]]));
      return { ...data, credentials: { '0': { ...password, ...values } } };
    },
  };
}
