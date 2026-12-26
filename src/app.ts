// Vercel entry point. Vercel only accepts an entry file that imports
// `express` itself, so the instance is created here. Local listening lives
// in `local.ts`.
import express from "express";
import { configureApp } from "./create-app";

const app = configureApp(express());

export = app;
