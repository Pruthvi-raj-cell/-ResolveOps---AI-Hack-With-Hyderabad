import {defineConfig} from '@playwright/test'
export default defineConfig({testDir:'e2e',timeout:100000,expect:{timeout:15000},use:{baseURL:'http://localhost:3000',channel:process.env.PW_CHANNEL||'msedge',headless:true}})
