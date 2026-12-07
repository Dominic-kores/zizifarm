import { useId } from "react";
import { useAction } from "../hooks/useAction";
import { Field, Submit, Feedback } from "./UI";
import { readable } from "../utils/format";

// Render the appropriate input from a field configuration.
function FormField({ field, initial }) {
  const {
    name,
    label,
    type = "text",
    options,
    suggestions,
    required = true,
    ...attributes
  } = field;

  const listId = useId();
  const value = initial[name] ?? "";

  return (
    <Field label={label}>
      {options ? (
        <select
          name={name}
          className="field"
          defaultValue={value}
          required={required}
          {...attributes}
        >
          <option value="">Select {label.toLowerCase()}</option>

          {options.map((item) => {
            const option = typeof item === "string"
              ? { value: item, label: readable(item) }
              : item;

            return (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            );
          })}
        </select>
      ) : type === "textarea" ? (
        <textarea
          name={name}
          className="field"
          defaultValue={value}
          required={required}
          {...attributes}
        />
      ) : (
        <>
          <input
            type={type}
            name={name}
            className="field"
            defaultValue={value}
            required={required}
            list={suggestions ? listId : undefined}
            {...attributes}
          />

          {suggestions && (
            <datalist id={listId}>
              {suggestions.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          )}
        </>
      )}
    </Field>
  );
}

// Shared form component for registration and record management.
export default function Form({
  title,
  fields,
  initial = {},
  onSubmit,
  onSuccess,
  children,
  submitLabel = "Save record",
  successMessage = "Record saved successfully",
  reload = true,
  reset = true,
  disabled = false,
}) {
  const action = useAction();

  // Collect form values and execute the supplied API operation.
  async function handleSubmit(event) {
    event.preventDefault();

    const form = event.currentTarget;

    const values = Object.fromEntries(
      [...new FormData(form).entries()]
        .filter(([, value]) => value !== "")
    );

    const result = await action.run(
      () => onSubmit(values),
      {
        success: successMessage,
        reload,
      }
    );

    if (result.ok) {
      if (reset) form.reset();

      onSuccess?.(result.data);
    }
  }

  return (
    <form className="panel space-y-4" onSubmit={handleSubmit}>
      {title && <h2 className="section-title">{title}</h2>}

      <Feedback error={action.error} message={action.message} />

      {/* Dynamically render the configured form fields. */}
      <fieldset
        disabled={action.busy || disabled}
        className="grid gap-4 md:grid-cols-2"
      >
        {fields.map((field) => (
          <FormField
            key={field.name}
            field={field}
            initial={initial}
          />
        ))}

        {children}
      </fieldset>

      <Submit busy={action.busy} disabled={disabled}>
        {submitLabel}
      </Submit>
    </form>
  );
}