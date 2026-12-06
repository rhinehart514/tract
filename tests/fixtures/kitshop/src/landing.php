<?php
// The page people land on. A link Tract wrote carries ?ref=<copy id>; it is read here.

function landing_ref(array $query): ?string
{
    $ref = $query['ref'] ?? null;
    return is_string($ref) && preg_match('/^[a-z0-9-]{1,64}$/', $ref) ? $ref : null;
}

function landing_page(array $query): string
{
    $ref = landing_ref($query);
    $analytics = $ref ? "<script>window.attribution = {ref: '" . $ref . "'};</script>" : '';
    return "<h1>Find where mice get in</h1>" . $analytics . "<form method='post' action='/checkout.php'><button>Order the kit: $295</button></form>";
}
