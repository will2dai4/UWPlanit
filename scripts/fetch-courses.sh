#!/bin/bash

# Install dependencies if needed
if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

# Reads UW_API_KEY from the environment or .env
npm run fetch:courses
