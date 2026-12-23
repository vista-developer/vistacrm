"use client";

import { useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ListToolbar } from "@/components/common/ListToolbar";
import { AddCurrencyDialog } from "@/components/settings/currencies/AddCurrencyDialog";
import { TurnOffCurrencyDialog } from "@/components/settings/currencies/TurnOffCurrencyDialog";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { isApiError } from "@/lib/api-error";
import { currencyName } from "@/lib/money";
import {
  useGetCurrencySettingsQuery,
  useMakeDefaultCurrencyMutation,
} from "@/store/api/settingsApi";

export function CurrenciesManagement() {
  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useGetCurrencySettingsQuery();
  const [makeDefault, { isLoading: changingDefault }] =
    useMakeDefaultCurrencyMutation();
  const addDialog = useExitableDialog<true>();
  const turnOffDialog = useExitableDialog<string>();
  const { hide: hideAdd } = addDialog;
  const { hide: hideTurnOff } = turnOffDialog;
  const [announcement, setAnnouncement] = useState("");

  // The page can stay mounted but hidden; close any dialog when it is hidden.
  useEffect(
    () => () => {
      hideAdd();
      hideTurnOff();
    },
    [hideAdd, hideTurnOff],
  );

  const view = currentData ?? (isError ? undefined : data);
  // The default first, then the others in the order the API returns them.
  const rows = view
    ? [
        view.default,
        ...view.active.filter((code) => code !== view.default),
      ]
    : [];

  async function setDefault(code: string) {
    try {
      await makeDefault(code).unwrap();
      toast.success(`${code} is now the default currency`);
      setAnnouncement(`${code} is now the default currency`);
    } catch (err) {
      toast.error(
        isApiError(err) ? err.message : "Something went wrong. Try again.",
      );
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        refreshLabel="Refresh currencies"
        onRefresh={() => void refetch()}
        isRefreshing={isFetching}
        actions={
          view ? (
            <Button
              type="button"
              size="sm"
              className="max-md:h-11"
              disabled={view.available.length === 0}
              onClick={() => addDialog.show(true)}
            >
              <HugeiconsIcon
                icon={Add01Icon}
                strokeWidth={2}
                data-icon="inline-start"
              />
              Add currency
            </Button>
          ) : null
        }
      />
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          The currencies deals can be priced in. The default is chosen for every
          new deal.
        </p>
        <p role="status" className="min-h-5 text-sm text-muted-foreground">
          {announcement}
        </p>
      </div>

      {isError && view ? (
        <Alert variant="destructive">
          <AlertTitle>Currencies could not be refreshed</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            The list below may be out of date.
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading currencies"
          className="flex flex-col gap-2"
        >
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : !view ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertTitle>Currencies could not be loaded</AlertTitle>
            <AlertDescription>Something went wrong. Try again.</AlertDescription>
          </Alert>
          <div>
            <Button
              variant="secondary"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              Retry
            </Button>
          </div>
        </div>
      ) : (
        <Table aria-label="Active currencies">
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="h-10 w-28 text-xs font-medium text-muted-foreground">
                Code
              </TableHead>
              <TableHead className="h-10 text-xs font-medium text-muted-foreground">
                Name
              </TableHead>
              <TableHead className="h-10 w-12">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((code) => {
              const isDefault = code === view.default;
              return (
                <TableRow
                  key={code}
                  className="h-12 border-border/60 hover:bg-muted/40"
                >
                  <TableCell className="py-0 font-medium">{code}</TableCell>
                  <TableCell className="py-0">
                    <span className="flex items-center gap-2">
                      {currencyName(code)}
                      {isDefault ? (
                        <Badge className="h-6 border-0 bg-primary px-3 text-primary-foreground">
                          Default
                        </Badge>
                      ) : null}
                    </span>
                  </TableCell>
                  <TableCell className="py-0">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Actions for ${code}`}
                          />
                        }
                      >
                        <HugeiconsIcon
                          icon={MoreHorizontalIcon}
                          strokeWidth={2}
                        />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-60">
                        <DropdownMenuItem
                          disabled={isDefault || changingDefault}
                          onClick={() => void setDefault(code)}
                        >
                          Make default
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={isDefault}
                          onClick={() => turnOffDialog.show(code)}
                        >
                          <span className="flex flex-col">
                            Turn off
                            {isDefault ? (
                              <span className="text-xs text-muted-foreground">
                                Make another currency the default first
                              </span>
                            ) : null}
                          </span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <AddCurrencyDialog
        open={addDialog.open}
        session={addDialog.session}
        available={view?.available ?? []}
        onClose={addDialog.hide}
        onExited={addDialog.clear}
      />
      <TurnOffCurrencyDialog
        open={turnOffDialog.open}
        code={turnOffDialog.value}
        onClose={turnOffDialog.hide}
        onExited={turnOffDialog.clear}
      />
    </div>
  );
}
