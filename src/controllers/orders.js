import { createOrder, getOrder, listOrders, updateOrderStatus } from '../services/orders.js';

export async function getOrders(req, res) {
  res.json({ orders: await listOrders(req.user) });
}

export async function getOrderById(req, res) {
  res.json({ order: await getOrder(req.validated.params.id, req.user) });
}

export async function placeOrder(req, res) {
  res.status(201).json({ order: await createOrder(req.user.id, req.validated.body) });
}

export async function changeStatus(req, res) {
  const { params, body } = req.validated;
  res.json({ order: await updateOrderStatus(params.id, body.status) });
}
