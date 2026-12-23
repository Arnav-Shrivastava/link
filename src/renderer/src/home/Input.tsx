import { fieldStyle } from '../settings/fields';

export function Input({
  label,
  value,
  onChange,
  hidden,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hidden?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="block text-xs font-semibold">
      {label}
      <input
        type={hidden ? 'password' : 'text'}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className={`${fieldStyle} mt-1`}
      />
    </label>
  );
}
