import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import {
  checkPasswordPolicy,
  PASSWORD_RULE_LABELS,
  PASSWORD_RULE_ORDER,
} from "@/lib/password-policy";

type PasswordRequirementListProps = {
  password: string;
  touched: boolean;
  id?: string;
};

export function PasswordRequirementList({
  password,
  touched,
  id,
}: PasswordRequirementListProps) {
  const failedRules = checkPasswordPolicy(password);
  return (
    <ul id={id} className="flex flex-col gap-1 text-sm">
      {PASSWORD_RULE_ORDER.map((rule) => {
        const met = !failedRules.includes(rule) && touched;
        return (
          <li
            key={rule}
            className={
              met
                ? "flex items-center gap-2 text-foreground"
                : "flex items-center gap-2 text-muted-foreground"
            }
          >
            <HugeiconsIcon
              icon={met ? Tick02Icon : Cancel01Icon}
              strokeWidth={2}
              className="size-4"
              aria-hidden="true"
            />
            <span>
              {PASSWORD_RULE_LABELS[rule]}
              <span className="sr-only">{met ? " (met)" : " (not met)"}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
