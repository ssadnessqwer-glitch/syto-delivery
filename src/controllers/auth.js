import { login, register, updateAdminCredentials } from '../services/auth.js';

export async function registerUser(req, res) {
  res.status(201).json(await register(req.validated.body));
}

export async function loginUser(req, res) {
  res.json(await login(req.validated.body));
}

export async function changeAdminLogin(req, res) {
  res.json(await updateAdminCredentials(req.user.id, req.validated.body));
}
