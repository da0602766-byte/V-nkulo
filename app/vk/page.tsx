"use client";
import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * O que a tela aberta diz para a moldura: título do topo, voltar e a ação que
 * fica na barra do polegar. Só a tela visível fala; as escondidas se calam.
 */
export type PageInfo = { title: string; back: (() => void) | null; bare: boolean; nodock: boolean; action: boolean };
const START: PageInfo = { title: "", back: null, bare: false, nodock: false, action: false };
let stack: { id: number; info: PageInfo }[] = [];
let shown: PageInfo = START;
let slot: HTMLElement | null = null;
let next = 1;
const listeners = new Set<() => void>();
const notify = () => { shown = stack.length ? stack[stack.length - 1].info : START; listeners.forEach((listener) => listener()); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export const usePageInfo = () => useSyncExternalStore(subscribe, () => shown, () => START);
export const setDockSlot = (node: HTMLElement | null) => { if (slot !== node) { slot = node; listeners.forEach((listener) => listener()); } };
const useDockSlot = () => useSyncExternalStore(subscribe, () => slot, () => null);

/** `action` é o botão principal da tela aberta, que vai para a barra do polegar. */
export default function Page({ title, back = null, action = null, bare = false, nodock = false, children }: {
  title: string; back?: (() => void) | null; action?: ReactNode; bare?: boolean; nodock?: boolean; children?: ReactNode;
}) {
  const goBack = useRef(back);
  useLayoutEffect(() => { goBack.current = back; });
  const hasBack = Boolean(back), hasAction = Boolean(action);
  useLayoutEffect(() => {
    const id = next++;
    stack = [...stack, { id, info: { title, bare, nodock, action: hasAction, back: hasBack ? () => goBack.current?.() : null } }];
    notify();
    return () => { stack = stack.filter((page) => page.id !== id); notify(); };
  }, [title, bare, nodock, hasAction, hasBack]);
  const target = useDockSlot();
  return <>{children}{action && target ? createPortal(action, target) : null}</>;
}
