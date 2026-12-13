"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** The interactive Radix components, so e2e tests can open them under the strict CSP. */
export function PreviewInteractive() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Interactive</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end gap-4">
          <Field className="w-56">
            <FieldLabel htmlFor="ward">Ward</FieldLabel>
            <Select defaultValue="w3">
              <SelectTrigger id="ward" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="w3">Demo Ward 3</SelectItem>
                <SelectItem value="w4">Demo Ward 4</SelectItem>
                <SelectItem value="w5">Demo Ward 5</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline">Disable user</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Disable Demo Volunteer?</DialogTitle>
                <DialogDescription>
                  They&rsquo;re signed out everywhere immediately. You can re-enable them later.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">Cancel</Button>
                </DialogClose>
                <Button variant="destructive">Disable user</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">Review</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuLabel>Review incident</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem>Confirm</DropdownMenuItem>
              <DropdownMenuItem>Correct type</DropdownMenuItem>
              <DropdownMenuItem>Escalate</DropdownMenuItem>
              <DropdownMenuItem>Dismiss</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost">What&rsquo;s this?</Button>
            </TooltipTrigger>
            <TooltipContent>Viewing a precise location is logged.</TooltipContent>
          </Tooltip>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2">
            <Checkbox id="attest" />
            <Label htmlFor="attest">I am the responsible officer</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="live" defaultChecked />
            <Label htmlFor="live">Live updates</Label>
          </div>
        </div>

        <Field className="w-fit">
          <FieldLabel htmlFor="totp">Authenticator code</FieldLabel>
          <InputOTP id="totp" maxLength={6}>
            <InputOTPGroup>
              {Array.from({ length: 6 }, (_, i) => (
                <InputOTPSlot key={i} index={i} />
              ))}
            </InputOTPGroup>
          </InputOTP>
        </Field>

        <Tabs defaultValue="report-1">
          <TabsList>
            <TabsTrigger value="report-1">Report 1</TabsTrigger>
            <TabsTrigger value="report-2">Report 2</TabsTrigger>
          </TabsList>
          <TabsContent value="report-1" className="text-sm text-muted-foreground">
            Video · 0:42 · 21 chunks sealed
          </TabsContent>
          <TabsContent value="report-2" className="text-sm text-muted-foreground">
            Photo · result poster
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
