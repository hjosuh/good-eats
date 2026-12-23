import { useState } from 'react';
import { FormRow } from '@/components/groups/FormRow';
import { AvatarStack } from '@/components/recs/kit';
import { TagFoodiesSheet, withNames } from '@/components/TagFoodiesSheet';
import type { MiniProfile } from '@/lib/recs';
import { GROUP_MAX_FOODIES } from '@/lib/together';

/** A form row with the picked foodies, which opens the foodie sheet. */
export function FoodiePicker({
  picked,
  onChange,
  title,
  subtitle,
}: {
  picked: MiniProfile[];
  onChange: (picked: MiniProfile[]) => void;
  title: string;
  subtitle: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <FormRow
        ios="person.2"
        md="group"
        label="who"
        value={picked.length ? withNames(picked.map((p) => p.display_name || p.username)) : null}
        placeholder="add foodies"
        right={picked.length ? <AvatarStack people={picked} /> : null}
        onPress={() => setOpen(true)}
      />
      <TagFoodiesSheet
        open={open}
        selected={picked}
        title={title}
        subtitle={subtitle}
        max={GROUP_MAX_FOODIES}
        onClose={() => setOpen(false)}
        onDone={(next) => {
          onChange(next);
          setOpen(false);
        }}
      />
    </>
  );
}
