<?php
// Checkout: makes the Stripe Checkout Session for one kit.

function checkout_session_params(array $post): array
{
    return [
        'mode' => 'payment',
        'line_items' => [['price' => 'price_kit_295', 'quantity' => 1]],
        'metadata' => ['offer' => 'kit'],
        'success_url' => 'https://kitshop.example/thanks',
    ];
}

function checkout_promise(): string
{
    return 'Human review of your Night 1 recordings, within two days.';
}
